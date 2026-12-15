// 静默登录：建档、发放新用户见面礼，并在每天首次登录时自动赠送积分。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const NEW_USER_GIFT_CREDITS = 1; // 与 miniprogram/config/pricing.ts 保持一致

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  // 非小程序端调用（如命令行测试）没有 OPENID，直接返回错误而不是抛异常
  if (!OPENID) return { code: 401, message: 'no wx context' };
  const db = cloud.database();
  const users = db.collection('users');

  const exist = await users.where({ _openid: OPENID }).limit(1).get();
  let isNew = false;
  if (exist.data.length === 0) {
    // 云函数端 add 不会自动带 _openid，必须显式写入。
    await users.add({
      data: {
        _openid: OPENID,
        plan: 'free',
        credits: NEW_USER_GIFT_CREDITS,
        plusExpiresAt: null,
        createdAt: db.serverDate(),
      },
    });
    isNew = true;
  }

  let dailyGift = null;
  try {
    const res = await cloud.callFunction({
      name: 'credits',
      data: { action: 'dailyGrant', openid: OPENID },
    });
    if (res.result && res.result.code === 0) dailyGift = res.result.data;
  } catch (e) {
    // 查询积分或进入“我的”时会再次尝试，登录本身不受赠送失败影响。
    console.warn('每日积分赠送失败，将在查询积分时重试', e);
  }

  return { code: 0, data: { openid: OPENID, isNew, dailyGift } };
};
