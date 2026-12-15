// 埋点上报云函数：接收客户端批量事件，写入 events 集合。
// 隐私红线：事件只含动作与少量元数据（心情/模板 id 等），绝不含日记与信件正文；
// events 集合权限应为「所有用户不可读」，仅云函数可写。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();

  if (event.action !== 'report') return { code: 400, message: 'unknown action' };

  const events = Array.isArray(event.events) ? event.events.slice(0, 30) : [];
  const tasks = events.map((e) =>
    db.collection('events').add({
      data: {
        _openid: OPENID,
        event: String(e.event || '').slice(0, 50),
        data: e.data || {},
        ts: e.ts || Date.now(),
        createdAt: db.serverDate(),
      },
    }).catch((err) => console.warn('事件写入失败', err))
  );
  await Promise.all(tasks);
  return { code: 0, data: { received: events.length } };
};
