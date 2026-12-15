// 埋点统计云函数：漏斗数据聚合，仅运营者可见（ADMIN_OPENIDS 白名单）。
// 配置方法：上线后先在云开发控制台 users 集合找到自己的 _openid 填入下方。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// ============ 部署前必须填写：运营者的 openid ============
const ADMIN_OPENIDS = ['YOUR_ADMIN_OPENID'];

// 核心漏斗事件（与 miniprogram/services/track.ts 打点保持一致）
const FUNNEL_EVENTS = [
  'user_new', 'share_landing',
  'home_visit', 'home_entry_card', 'home_entry_letter', 'home_entry_diary',
  'card_generate_start', 'card_generate_success', 'card_save', 'card_share',
  'link_card_to_diary',
  'diary_save_success', 'link_hint_show', 'link_hint_accept',
  'letter_generate_start', 'letter_generate_success', 'letter_unlock',
  'ad_watch', 'credit_earn', 'letter_share', 'letter_view_open',
  'weekly_read', 'weekly_card_save',
  'crisis_hit', 'data_export', 'data_delete_all',
];

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!ADMIN_OPENIDS.includes(OPENID)) {
    return { code: 403, message: '暂无权限' };
  }
  const db = cloud.database();
  const _ = db.command;
  const $ = db.command.aggregate;
  const days = Math.min(parseInt(event.days, 10) || 7, 30);
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);

  // 1) 漏斗：按事件名聚合计数
  const funnelRes = await db.collection('events').aggregate()
    .match({ createdAt: _.gte(since) })
    .group({ _id: '$event', count: $.sum(1) })
    .end();
  const funnel = {};
  funnelRes.list.forEach((r) => { funnel[r._id] = r.count; });

  // 2) 全局计数
  const usersTotal = await db.collection('users').count();
  const crisisTotal = await db.collection('crisis_events')
    .where({ createdAt: _.gte(since) }).count();

  // 3) 成本：usage_logs 的 tokens/cost 汇总（模板模式下均为 0，接入 AI 后生效）
  const costRes = await db.collection('usage_logs').aggregate()
    .match({ createdAt: _.gte(since) })
    .group({ _id: null, tokens: $.sum('$tokens'), cost: $.sum('$cost') })
    .end();
  const costs = costRes.list[0] || { tokens: 0, cost: 0 };

  return {
    code: 0,
    data: {
      days,
      funnel,
      funnelEvents: FUNNEL_EVENTS,
      usersTotal: usersTotal.total,
      crisisTotal: crisisTotal.total,
      tokens: costs.tokens || 0,
      cost: costs.cost || 0,
    },
  };
};
