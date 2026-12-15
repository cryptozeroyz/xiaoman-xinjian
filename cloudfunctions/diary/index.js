// 日记云函数：每日打卡（一天一条，重复提交即更新）、模板化回应、
// 最近 7 天列表与趋势（心情折线数据 + 高频词）。
// 隐私红线：diary_entries 行级权限「仅创建者可读写」，云函数只服务本人请求；
// 未经「日记存储同意」（diaryConsentAt）不写入任何内容。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const REPLIES = require('./reply-templates.json').replies;

// 心情 → 折线图数值（1-5），客户端与服务端共用此约定
const MOOD_VALUE = { 开心: 5, 平静: 4, 想念: 3, 疲惫: 2, 迷茫: 2, 委屈: 1, 焦虑: 1 };

const FREE_DAYS = 7; // 免费可见最近 7 天（Plus 完整历史，阶段四接入）

function todayStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000); // 东八区
  return d.toISOString().slice(0, 10);
}

// 高频词：简单二元分词 + 停用词过滤（占位居多于精准，阶段四开启 AI 后可替换）
const STOP_CHARS = new Set('的了我在是有和就都也不很还着吧呢啊吗得地这那个们到说会能可以为对把被让向从但而又再最更'.split(''));
const STOP_WORDS = new Set([
  '自己', '今天', '真的', '觉得', '一个', '没有', '什么', '时候', '现在', '知道',
  '还是', '就是', '不是', '这样', '那样', '一些', '可能', '因为', '所以', '如果',
  '虽然', '已经', '一直', '一下', '一点', '这么', '那么', '怎么', '我们', '他们',
]);
function topKeywords(texts, n = 5) {
  const freq = {};
  texts.forEach((t) => {
    const clean = String(t || '').replace(/[^一-龥]/g, '');
    for (let i = 0; i < clean.length - 1; i++) {
      const w = clean.slice(i, i + 2);
      if (STOP_WORDS.has(w) || STOP_CHARS.has(w[0]) || STOP_CHARS.has(w[1])) continue;
      freq[w] = (freq[w] || 0) + 1;
    }
  });
  return Object.entries(freq)
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([word, count]) => ({ word, count }));
}

function pickReply(mood) {
  const pool = REPLIES[mood] || REPLIES['平静'];
  return pool[Math.floor(Math.random() * pool.length)];
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();
  const _ = db.command;
  const diary = db.collection('diary_entries');

  // ---------- 打卡/更新今日 ----------
  if (event.action === 'save') {
    const mood = String(event.mood || '');
    const content = String(event.content || '').slice(0, 1000);
    if (!MOOD_VALUE[mood]) return { code: 400, message: '请先选一个心情' };

    // 日记存储同意：首次必须显式同意（合规要求，单独勾选）
    const userRes = await db.collection('users').where({ _openid: OPENID }).limit(1).get();
    let user = userRes.data[0];
    if (!user) {
      // 静默登录失败等极端情况：补建档案（与 login 云函数建档逻辑一致），
      // 否则下面的 doc(user._id) 会因 _id 为 undefined 而抛错
      const added = await db.collection('users').add({
        data: {
          _openid: OPENID,
          plan: 'free',
          credits: 1, // 新用户见面礼，与 login 云函数保持一致
          plusExpiresAt: null,
          createdAt: db.serverDate(),
        },
      });
      user = { _id: added._id };
    }
    if (!user.diaryConsentAt) {
      if (event.consent !== true) return { code: 403, message: 'CONSENT' };
      await db.collection('users').doc(user._id).update({
        data: { diaryConsentAt: db.serverDate() },
      });
    }

    // 服务端安全复核（客户端已做危机词检测）
    if (content) {
      try {
        const check = await cloud.callFunction({
          name: 'security',
          data: { action: 'check', content, source: 'diary', openid: OPENID },
        });
        const result = check.result;
        if (!result || result.code !== 0) {
          return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };
        }
        if (result.data === 'crisis') return { code: 451, message: 'CRISIS' };
        if (result.data === 'risky') return { code: 403, message: 'BLOCKED' };
        if (result.data !== 'ok') return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };
      } catch (e) {
        console.warn('security 复核失败', e);
        return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };
      }
    }

    const dateStr = todayStr();
    const exist = await diary.where({ _openid: OPENID, dateStr }).limit(1).get();

    if (exist.data.length) {
      // 今天已打卡：更新内容，保留原回应（回应是「那一刻」的，不重复生成）
      await diary.doc(exist.data[0]._id).update({ data: { mood, content } });
      return {
        code: 0,
        data: { updated: true, reply: exist.data[0].ai_reply, dateStr },
      };
    }

    const reply = pickReply(mood);
    await diary.add({
      data: {
        _openid: OPENID,
        mood,
        content,
        ai_reply: reply, // 字段名沿用设计；AI_ENABLED=false 时来自模板库
        dateStr,
        createdAt: db.serverDate(),
      },
    });
    await db.collection('usage_logs').add({
      data: { _openid: OPENID, feature: 'diary_save', tokens: 0, cost: 0, createdAt: db.serverDate() },
    });
    return { code: 0, data: { updated: false, reply, dateStr } };
  }

  // ---------- 最近 N 天列表（免费 7 天，Plus 会员可至 31 天） ----------
  if (event.action === 'list') {
    const userRes = await db.collection('users').where({ _openid: OPENID }).limit(1).get();
    const u = userRes.data[0] || {};
    const isPlus =
      u.plan === 'plus' && u.plusExpiresAt && new Date(u.plusExpiresAt).getTime() > Date.now();
    const maxDays = isPlus ? 31 : FREE_DAYS;
    const days = Math.min(parseInt(event.days, 10) || FREE_DAYS, maxDays);
    const since = new Date(Date.now() - days * 24 * 3600 * 1000);
    const res = await diary
      .where({ _openid: OPENID, createdAt: _.gte(since) })
      .orderBy('createdAt', 'desc')
      .limit(days * 2)
      .get();
    return {
      code: 0,
      data: res.data.map((d) => ({
        entryId: d._id,
        mood: d.mood,
        content: d.content,
        reply: d.ai_reply,
        dateStr: d.dateStr,
        createdAt: d.createdAt,
      })),
    };
  }

  // ---------- 今日状态（打开日记页时预填） ----------
  if (event.action === 'today') {
    const dateStr = todayStr();
    const res = await diary.where({ _openid: OPENID, dateStr }).limit(1).get();
    const userRes = await db.collection('users').where({ _openid: OPENID }).limit(1).get();
    return {
      code: 0,
      data: {
        entry: res.data[0]
          ? { mood: res.data[0].mood, content: res.data[0].content, reply: res.data[0].ai_reply }
          : null,
        consented: !!(userRes.data[0] && userRes.data[0].diaryConsentAt),
      },
    };
  }

  // ---------- 趋势：7 天心情数值 + 高频词 ----------
  if (event.action === 'trends') {
    const since = new Date(Date.now() - FREE_DAYS * 24 * 3600 * 1000);
    const res = await diary
      .where({ _openid: OPENID, createdAt: _.gte(since) })
      .orderBy('createdAt', 'asc')
      .limit(FREE_DAYS * 2)
      .get();
    const points = res.data.map((d) => ({
      dateStr: d.dateStr,
      mood: d.mood,
      value: MOOD_VALUE[d.mood] || 3,
    }));
    return {
      code: 0,
      data: {
        points,
        keywords: topKeywords(res.data.map((d) => d.content)),
        days: FREE_DAYS,
      },
    };
  }

  return { code: 400, message: 'unknown action' };
};
