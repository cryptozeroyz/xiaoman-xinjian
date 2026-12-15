// 每周信云函数：
// - 定时触发（每周日 20:07）：为本周有日记记录的用户生成模板化周信，幂等（同周不重复）。
// - list / get：用户查看自己的周信列表与全文（行级权限）。
// - generateForMe：供本人手动触发（验收测试用，同样幂等）。
// 隐私：周信内容只基于本人日记生成、仅本人可见。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const TPL = require('./weekly-templates.json');

// 周信是否 Plus 专享：当前流量主方案无付费渠道，默认全员可收；
// 将来开通支付后改为 true，并在 list/get 中加 Plus 校验。
const PLUS_ONLY = false;

const MOOD_VALUE = { 开心: 5, 平静: 4, 想念: 3, 疲惫: 2, 迷茫: 2, 委屈: 1, 焦虑: 1 };

// 东八区今天 00:00 对应的 Date
function tzToday() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 8 * 3600 * 1000);
}

// 本周起点：最近 7 天的第 1 天（周信覆盖「今天往前 6 天」这一周）
function weekRange() {
  const end = tzToday();
  const start = new Date(end.getTime() - 6 * 24 * 3600 * 1000);
  const fmt = (d) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  return { start, end, startStr: fmt(start), endStr: fmt(end) };
}

// 用一周的日记拼一封模板化周信
function buildLetter(entries) {
  const n = entries.length;
  const values = entries.map((e) => MOOD_VALUE[e.mood] || 3);
  const avg = values.reduce((a, b) => a + b, 0) / n;

  // 主导心情
  const counts = {};
  entries.forEach((e) => { counts[e.mood] = (counts[e.mood] || 0) + 1; });
  const dominantMood = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

  // 前后半周趋势（记录太少时不做判断）
  const half = Math.floor(n / 2);
  let trendLine = '';
  if (n >= 4) {
    const first = values.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const second = values.slice(half).reduce((a, b) => a + b, 0) / (n - half);
    if (second - first >= 1) trendLine = TPL.trendUp;
    else if (first - second >= 1) trendLine = TPL.trendDown;
  }

  // 高频词（与 diary 云函数同规则的简版）
  const keyword = topKeyword(entries.map((e) => e.content));

  const greeting = n >= 5 ? TPL.greeting.high : n >= 3 ? TPL.greeting.mid : TPL.greeting.low;
  const parts = [
    `这一周，看见你了。`,
    `${greeting}这 7 天里，你记录了 ${n} 天。`,
    TPL.moodLine[dominantMood] || '',
    trendLine,
    keyword ? TPL.keyword.replace('{{word}}', keyword) : '',
    avg <= 2 ? TPL.lowWeek : TPL.normalWeek,
    TPL.sign,
  ].filter(Boolean);

  return { content: parts.join('\n\n'), dominantMood };
}

const STOP_CHARS = new Set('的了我在是有和就都也不很还着吧呢啊吗得地这那个们到说会能可以为对把被让向从但而又再最更'.split(''));
const STOP_WORDS = new Set(['自己', '今天', '真的', '觉得', '一个', '没有', '什么', '时候', '现在', '知道', '还是', '就是', '不是', '这样', '那样', '可能', '因为', '所以', '如果', '已经', '一直', '我们', '他们']);
function topKeyword(texts) {
  const freq = {};
  texts.forEach((t) => {
    const clean = String(t || '').replace(/[^一-龥]/g, '');
    for (let i = 0; i < clean.length - 1; i++) {
      const w = clean.slice(i, i + 2);
      if (STOP_WORDS.has(w) || STOP_CHARS.has(w[0]) || STOP_CHARS.has(w[1])) continue;
      freq[w] = (freq[w] || 0) + 1;
    }
  });
  const top = Object.entries(freq).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : '';
}

// 为单个用户生成本周信（幂等：同一周已存在则跳过）
async function generateForUser(db, openid, range) {
  const weekly = db.collection('weekly_letters');
  const exist = await weekly.where({ _openid: openid, weekStart: range.startStr }).count();
  if (exist.total > 0) return { created: false };

  const res = await db.collection('diary_entries')
    .where({ _openid: openid, createdAt: db.command.gte(range.start) })
    .orderBy('createdAt', 'asc')
    .limit(20)
    .get();
  if (res.data.length === 0) return { created: false };

  const { content, dominantMood } = buildLetter(res.data);
  await weekly.add({
    data: {
      _openid: openid,
      weekStart: range.startStr,
      weekEnd: range.endStr,
      content,
      dominantMood,
      read: false,
      createdAt: db.serverDate(),
    },
  });
  return { created: true };
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();
  const range = weekRange();

  // ---------- 定时触发 / 管理员触发：为所有本周有记录的用户生成 ----------
  if (event.Type === 'Timer' || event.action === 'generateAll') {
    // 近 7 天所有日记（早期规模直接在内存分组；量大后应改聚合查询）
    const res = await db.collection('diary_entries')
      .where({ createdAt: db.command.gte(range.start) })
      .limit(1000)
      .get();
    const openids = [...new Set(res.data.map((d) => d._openid))];
    let created = 0;
    for (const oid of openids) {
      const r = await generateForUser(db, oid, range);
      if (r.created) created++;
    }
    return { code: 0, data: { users: openids.length, created } };
  }

  // ---------- 本人手动生成（验收用，幂等） ----------
  if (event.action === 'generateForMe') {
    const r = await generateForUser(db, OPENID, range);
    return { code: 0, data: r };
  }

  // ---------- 我的周信列表 ----------
  if (event.action === 'list') {
    const res = await db.collection('weekly_letters')
      .where({ _openid: OPENID })
      .orderBy('weekStart', 'desc')
      .limit(20)
      .get();
    return {
      code: 0,
      data: res.data.map((d) => ({
        letterId: d._id,
        weekStart: d.weekStart,
        weekEnd: d.weekEnd,
        read: d.read,
        preview: String(d.content).split('\n')[0],
      })),
    };
  }

  // ---------- 读一封（标记已读） ----------
  if (event.action === 'get') {
    const doc = await db.collection('weekly_letters').doc(String(event.letterId || '')).get().catch(() => null);
    if (!doc || !doc.data || doc.data._openid !== OPENID) return { code: 403, message: '没有权限' };
    if (!doc.data.read) {
      await db.collection('weekly_letters').doc(doc.data._id).update({ data: { read: true } });
    }
    return {
      code: 0,
      data: {
        content: doc.data.content,
        weekStart: doc.data.weekStart,
        weekEnd: doc.data.weekEnd,
        dominantMood: doc.data.dominantMood,
      },
    };
  }

  return { code: 400, message: 'unknown action' };
};
