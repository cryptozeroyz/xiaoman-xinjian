// 积分云函数：每日自动赠送、余额查询，以及保留的广告奖励能力。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const DAILY_GIFT_CREDITS = 10; // 与 miniprogram/config/pricing.ts 保持一致
const DAILY_AD_LIMIT = 5; // 与 miniprogram/config/ads.ts 保持一致

function todayStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000); // 东八区
  return d.toISOString().slice(0, 10);
}

async function grantDailyCredits(db, users, openid, user) {
  const _ = db.command;
  const today = todayStr();
  // 日期条件与递增在同一个原子更新中完成，重复打开或并发调用也只送一次。
  const updated = await users.where({
    _id: user._id,
    _openid: openid,
    dailyGrantDate: _.neq(today),
  }).update({
    data: {
      credits: _.inc(DAILY_GIFT_CREDITS),
      dailyGrantDate: today,
    },
  });
  const grantedToday = !!(updated.stats && updated.stats.updated > 0);
  if (grantedToday) {
    await db.collection('usage_logs').add({
      data: {
        _openid: openid,
        feature: 'daily_credit_grant',
        detail: String(DAILY_GIFT_CREDITS),
        tokens: 0,
        cost: 0,
        createdAt: db.serverDate(),
      },
    });
  }
  const fresh = await users.doc(user._id).get();
  return {
    credits: fresh.data.credits || 0,
    grantedToday,
    dailyGiftCredits: DAILY_GIFT_CREDITS,
  };
}

exports.main = async (event) => {
  const { OPENID: CONTEXT_OPENID } = cloud.getWXContext();
  const OPENID = CONTEXT_OPENID || String(event.openid || '');
  if (!OPENID) return { code: 401, message: 'no wx context' };
  const db = cloud.database();
  const _ = db.command;
  const users = db.collection('users');

  const res = await users.where({ _openid: OPENID }).limit(1).get();
  if (!res.data.length) return { code: 404, message: '用户不存在' };
  const user = res.data[0];

  // ---------- 查询余额或每日登录赠送：同一天只自动发放一次 ----------
  if (event.action === 'get' || event.action === 'dailyGrant') {
    const data = await grantDailyCredits(db, users, OPENID, user);
    return { code: 0, data };
  }

  // ---------- 看完广告，发放 1 积分（每日上限，正式版入口暂关闭） ----------
  if (event.action === 'earn') {
    const today = todayStr();
    const earnedToday = user.adEarnDate === today ? (user.adEarnCount || 0) : 0;
    if (earnedToday >= DAILY_AD_LIMIT) {
      return { code: 429, message: 'AD_CAP' };
    }
    await users.doc(user._id).update({
      data: {
        credits: _.inc(1),
        adEarnDate: today,
        adEarnCount: earnedToday + 1,
      },
    });
    await db.collection('usage_logs').add({
      data: { _openid: OPENID, feature: 'ad_reward', tokens: 0, cost: 0, createdAt: db.serverDate() },
    });
    return {
      code: 0,
      data: { credits: (user.credits || 0) + 1, earnedToday: earnedToday + 1, dailyLimit: DAILY_AD_LIMIT },
    };
  }

  return { code: 400, message: 'unknown action' };
};
