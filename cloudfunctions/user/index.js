// 用户信息聚合：我的页面展示用（积分、会员状态、今日已生成卡片数）。
// Plus 判定：plan === 'plus' 且 plusExpiresAt 在未来。
// 当前无支付渠道，Plus 通过在云控制台手动编辑 users 文档授予（见项目说明）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

function checkPlus(user) {
  return (
    user.plan === 'plus' &&
    user.plusExpiresAt &&
    new Date(user.plusExpiresAt).getTime() > Date.now()
  );
}

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();
  const _ = db.command;

  const userRes = await db.collection('users').where({ _openid: OPENID }).limit(1).get();
  const user = userRes.data[0] || { plan: 'free', credits: 0 };
  const isPlus = checkPlus(user);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const used = await db
    .collection('cards')
    .where({ _openid: OPENID, createdAt: _.gte(todayStart) })
    .count();

  return {
    code: 0,
    data: {
      plan: user.plan || 'free',
      isPlus,
      // Plus 有效期（仅 Plus 用户有值），客户端展示用
      plusExpiresAt: isPlus ? user.plusExpiresAt : null,
      credits: user.credits || 0,
      usedToday: used.total,
      dailyLimit: isPlus ? Infinity : 3,
    },
  };
};
