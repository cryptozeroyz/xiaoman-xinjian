// 治愈卡片云函数：限额检查 → 输入安全审核 → 从文案库抽卡 → 落库 → 返回。
// 注意：AI_ENABLED=false 阶段不做任何模型调用，全部走内置文案库。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const textLib = require('./card-texts.json').texts;

const DAILY_FREE_LIMIT = 3; // 免费用户每日 3 张，与 config/pricing.ts 一致

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();
  const _ = db.command;

  // ---------- 轻量动作：只按心情返回一条文案，不计限额、不落库 ----------
  // 供周信页「本周治愈卡片」等场景复用文案库。
  if (event.action === 'pickText') {
    const pool = textLib.filter((t) => t.moods.includes(String(event.mood || '')));
    const source = pool.length ? pool : textLib;
    const item = source[Math.floor(Math.random() * source.length)];
    return { code: 0, data: { content: item.text, textId: item.id } };
  }

  const moodTags = Array.isArray(event.moodTags) ? event.moodTags.slice(0, 2) : [];
  const inputText = String(event.text || '').slice(0, 200);
  const recentIds = Array.isArray(event.recentIds) ? event.recentIds : [];
  if (moodTags.length === 0) return { code: 400, message: '请先选一个心情' };

  // 1) 每日限额（Plus 会员不限次数，并享有去水印权益）
  const userRes = await db.collection('users').where({ _openid: OPENID }).limit(1).get();
  const user = userRes.data[0] || {};
  const isPlus =
    user.plan === 'plus' &&
    user.plusExpiresAt &&
    new Date(user.plusExpiresAt).getTime() > Date.now();

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const used = await db
    .collection('cards')
    .where({ _openid: OPENID, createdAt: _.gte(todayStart) })
    .count();
  if (!isPlus && used.total >= DAILY_FREE_LIMIT) {
    return { code: 429, message: 'LIMIT' };
  }

  // 2) 自由输入文本的二次安全审核（客户端已过一遍，服务端必须复核，防止绕过）
  if (inputText) {
    try {
      const check = await cloud.callFunction({
        name: 'security',
        data: { action: 'check', content: inputText, source: 'card', openid: OPENID },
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

  // 3) 抽卡：匹配心情标签，优先避开用户最近见过的，避免短期重复
  let pool = textLib.filter(
    (t) => t.moods.some((m) => moodTags.includes(m)) && !recentIds.includes(t.id)
  );
  if (pool.length === 0) {
    pool = textLib.filter((t) => t.moods.some((m) => moodTags.includes(m)));
  }
  const pick = pool[Math.floor(Math.random() * pool.length)];

  // 4) 落库（用户自己的数据，行级权限隔离）
  await db.collection('cards').add({
    data: {
      _openid: OPENID,
      moodTags,
      inputText,
      content: pick.text,
      textId: pick.id,
      createdAt: db.serverDate(),
    },
  });

  // 5) 成本记录：模板模式 tokens 为 0，保留结构便于接入 AI 后统计
  await db.collection('usage_logs').add({
    data: { _openid: OPENID, feature: 'card', tokens: 0, cost: 0, createdAt: db.serverDate() },
  });

  return {
    code: 0,
    data: {
      content: pick.text,
      textId: pick.id,
      usedToday: used.total + 1,
      dailyLimit: DAILY_FREE_LIMIT,
      isPlus, // 客户端据此决定是否渲染水印（Plus 去水印）
    },
  };
};
