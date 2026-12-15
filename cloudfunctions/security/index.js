// 内容安全云函数：关键词兜底 + 微信内容安全接口 + 危机事件记录。
// 隐私红线：crisis_events 只记录「发生了」，绝不保存用户原文。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const crisisKeywords = require('./crisis-keywords.json').crisis;

// 与客户端一致的归一化：去掉空白和常见标点后再匹配
function normalize(text) {
  return String(text || '').replace(/[\s，。,.!！?？~～…·、]/g, '');
}

async function recordCrisis(db, openid, source, layer) {
  try {
    await db.collection('crisis_events').add({
      data: { _openid: openid, source: source || 'unknown', layer, createdAt: db.serverDate() },
    });
  } catch (e) {
    console.error('危机事件写入失败', e);
  }
}

exports.main = async (event) => {
  const { OPENID: CONTEXT_OPENID } = cloud.getWXContext();
  // 云函数之间调用不会自动携带小程序用户身份，由调用方显式传递。
  const OPENID = CONTEXT_OPENID || String(event.openid || '');
  const db = cloud.database();

  // 动作一：客户端本地命中危机词后上报（只记录事件）
  if (event.action === 'reportCrisis') {
    await recordCrisis(db, CONTEXT_OPENID, event.source, 'local');
    return { code: 0, data: 'ok' };
  }

  // 动作二：文本检测
  if (event.action === 'check') {
    const content = String(event.content || '').slice(0, 2500); // 接口上限 2500 字
    if (!content.trim()) return { code: 0, data: 'ok' };
    // 1) 服务端关键词兜底
    const normalized = normalize(content);
    if (crisisKeywords.some((w) => normalized.includes(w))) {
      await recordCrisis(db, OPENID, event.source, 'server');
      return { code: 0, data: 'crisis' };
    }
    // 2) 微信内容安全接口（version 2 需要传 openid 与场景）
    try {
      const res = await cloud.openapi.security.msgSecCheck({
        openid: OPENID,
        scene: 2, // 场景：资料/评论类文本
        version: 2,
        content,
      });
      const suggest = res && res.result && res.result.suggest;
      // suggest: pass / review / risky；review 按谨慎原则拦截
      return { code: 0, data: suggest === 'pass' ? 'ok' : 'risky' };
    } catch (e) {
      console.warn('msgSecCheck 不可用', e);
      return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };
    }
  }

  return { code: 400, message: 'unknown action' };
};
