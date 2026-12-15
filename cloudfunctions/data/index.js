// 数据管理云函数：导出我的全部数据 / 一键删除全部数据。
// 隐私红线：只服务本人（OPENID 隔离）；删除不可恢复，客户端必须二次确认。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const COLLECTIONS = [
  'cards',
  'letters',
  'diary_entries',
  'weekly_letters',
  'usage_logs',
  'crisis_events',
  'orders',
  'events',
];
const PAGE_SIZE = 1000;

function withoutInternalFields(d) {
  const { _id, _openid, ...rest } = d;
  return rest;
}

async function getAllOwnData(db, name, openid) {
  const out = [];
  let offset = 0;
  while (true) {
    const res = await db.collection(name)
      .where({ _openid: openid })
      .orderBy('createdAt', 'desc')
      .skip(offset)
      .limit(PAGE_SIZE)
      .get();
    out.push(...res.data.map(withoutInternalFields));
    if (res.data.length < PAGE_SIZE) return out;
    offset += res.data.length;
  }
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { code: 401, message: 'no wx context' };
  const db = cloud.database();

  // ---------- 导出：汇总本人所有数据，任何集合读取失败都不返回不完整结果 ----------
  if (event.action === 'export') {
    const out = { exportedAt: new Date().toISOString(), profile: null };
    try {
      const userRes = await db.collection('users').where({ _openid: OPENID }).limit(1).get();
      if (userRes.data[0]) out.profile = withoutInternalFields(userRes.data[0]);
      for (const name of COLLECTIONS) {
        out[name] = await getAllOwnData(db, name, OPENID);
      }
    } catch (e) {
      console.error('数据导出失败', e);
      return { code: 500, message: '数据导出未完成，请稍后重试' };
    }
    return { code: 0, data: out };
  }

  // ---------- 一键删除：所有内容成功后才删除账号，任何失败都明确返回 ----------
  if (event.action === 'deleteAll') {
    const counts = {};
    const failed = [];
    for (const name of COLLECTIONS) {
      try {
        const res = await db.collection(name).where({ _openid: OPENID }).remove();
        counts[name] = res.stats ? res.stats.removed : 0;
      } catch (e) {
        console.error(`删除集合 ${name} 失败`, e);
        failed.push(name);
      }
    }
    if (failed.length) {
      return { code: 500, message: '部分数据尚未删除，请稍后重试', data: { failed } };
    }
    try {
      await db.collection('users').where({ _openid: OPENID }).remove();
    } catch (e) {
      console.error('删除用户档案失败', e);
      return { code: 500, message: '账号信息尚未删除，请稍后重试' };
    }
    return { code: 0, data: counts };
  }

  return { code: 400, message: 'unknown action' };
};
