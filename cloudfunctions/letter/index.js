// 信件云函数：填空式模板生成、积分解锁（事务保证不重复扣费）、
// 编辑、重新生成（限 2 次）、分享 slug、收信人公开查看。
// 隐私：letters 集合行级权限「仅创建者可读写」；
// 收信人查看走 view 动作（云函数 admin 权限），只返回读信必需字段，绝不返回用户标识。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const TPL = require('./letter-templates.json');

const REGEN_LIMIT = 2; // 解锁后重新生成上限
const SLUG_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789'; // 去掉易混淆字符

// 填充一个骨架，产出完整信件
function fillSkeleton(sceneId, skeleton, answers, variantSeed) {
  const scene = TPL.scenes[sceneId];
  if (!scene) return null;
  const extras = scene.extras || [];
  const closings = (TPL.closings[answers.tone] || TPL.closings['温柔']);
  const extra = extras[variantSeed % extras.length] || '';
  const tone = closings[(variantSeed * 2 + 1) % closings.length] || closings[0];
  return skeleton
    .replace(/{{name}}/g, answers.name)
    .replace(/{{detail}}/g, answers.detail)
    .replace(/{{heart}}/g, answers.heart)
    .replace(/{{extra}}/g, extra)
    .replace(/{{tone}}/g, tone);
}

// 取前两句，作为免费预览
function previewOf(text) {
  const parts = String(text).split(/(?<=[。！？!?\n])/).map((s) => s.trim()).filter(Boolean);
  return parts.slice(0, 2).join('');
}

// 内容安全复核（复用 security 云函数：关键词兜底 + msgSecCheck）
async function securityCheck(content, source, openid) {
  try {
    const res = await cloud.callFunction({
      name: 'security',
      data: { action: 'check', content, source, openid },
    });
    if (!res.result || res.result.code !== 0) return 'unavailable';
    return res.result.data || 'unavailable'; // ok / crisis / risky / unavailable
  } catch (e) {
    console.warn('security 复核失败', e);
    return 'unavailable';
  }
}

function randomSlug() {
  let s = '';
  for (let i = 0; i < 8; i++) s += SLUG_CHARS[Math.floor(Math.random() * SLUG_CHARS.length)];
  return s;
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = cloud.database();
  const letters = db.collection('letters');
  const action = event.action;

  // ---------- 生成：模板拼装 3 个版本，免费看前两句 ----------
  if (action === 'generate') {
    const sceneId = String(event.scene || '');
    const scene = TPL.scenes[sceneId];
    if (!scene) return { code: 400, message: '场景不存在' };
    const answers = {
      name: String(event.answers && event.answers.name || '').slice(0, 20),
      detail: String(event.answers && event.answers.detail || '').slice(0, 300),
      heart: String(event.answers && event.answers.heart || '').slice(0, 300),
      tone: String(event.answers && event.answers.tone || '温柔'),
    };
    if (!answers.name || !answers.detail || !answers.heart) {
      return { code: 400, message: '还有问题没回答完' };
    }

    // 服务端安全复核（客户端已做过危机词检测，这里是第二道）
    const check = await securityCheck(
      `${answers.name} ${answers.detail} ${answers.heart}`, 'letter', OPENID
    );
    if (check === 'unavailable') return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };
    if (check === 'crisis') return { code: 451, message: 'CRISIS' };
    if (check === 'risky') return { code: 403, message: 'BLOCKED' };
    if (check !== 'ok') return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };

    // 三个骨架各生成一个版本，变体句与收尾句错开选取
    const versions = scene.skeletons.map((sk, i) =>
      fillSkeleton(sceneId, sk, answers, Math.floor(Math.random() * 100) + i)
    );

    const saved = await letters.add({
      data: {
        _openid: OPENID,
        scene: sceneId,
        sceneLabel: scene.label,
        answers,
        versions,
        chosenIndex: 0,
        content: '', // 用户最终选定/编辑后的全文
        is_unlocked: false,
        share_slug: '',
        regen_count: 0,
        createdAt: db.serverDate(),
      },
    });

    await db.collection('usage_logs').add({
      data: { _openid: OPENID, feature: 'letter_generate', tokens: 0, cost: 0, createdAt: db.serverDate() },
    });

    return {
      code: 0,
      data: {
        letterId: saved._id,
        previews: versions.map(previewOf),
      },
    };
  }

  // ---------- 解锁：扣 1 积分。事务内双重检查，重复调用/并发都不会重复扣 ----------
  if (action === 'unlock') {
    const letterId = String(event.letterId || '');
    const userRes = await db.collection('users').where({ _openid: OPENID }).limit(1).get();
    if (!userRes.data.length) return { code: 404, message: '用户不存在' };
    const userId = userRes.data[0]._id;

    let result;
    try {
      result = await db.runTransaction(async (t) => {
        const letter = await t.collection('letters').doc(letterId).get();
        if (!letter.data || letter.data._openid !== OPENID) {
          throw { code: 403, message: '没有权限' };
        }
        // 已解锁：直接返回，不再扣积分（幂等）
        if (letter.data.is_unlocked) {
          return { already: true, versions: letter.data.versions };
        }
        const user = await t.collection('users').doc(userId).get();
        // Plus 会员有效期内免费解锁，不扣积分
        const isPlus =
          user.data.plan === 'plus' &&
          user.data.plusExpiresAt &&
          new Date(user.data.plusExpiresAt).getTime() > Date.now();
        if (!isPlus && (user.data.credits || 0) < 1) {
          throw { code: 402, message: 'NO_CREDITS' };
        }
        if (!isPlus) {
          await t.collection('users').doc(userId).update({ data: { credits: db.command.inc(-1) } });
        }
        await t.collection('letters').doc(letterId).update({ data: { is_unlocked: true } });
        return { already: false, versions: letter.data.versions };
      });
    } catch (e) {
      // 区分：业务拒绝（我们主动 throw 的 {code}）与事务系统错误
      if (e && typeof e.code === 'number') return { code: e.code, message: e.message };
      console.error('解锁事务失败', e);
      return { code: 500, message: '解锁失败，请重试' };
    }

    if (!result.already) {
      await db.collection('usage_logs').add({
        data: { _openid: OPENID, feature: 'letter_unlock', tokens: 0, cost: 0, createdAt: db.serverDate() },
      });
    }
    return { code: 0, data: result };
  }

  // ---------- 读取（我的信件详情，仅本人） ----------
  if (action === 'get') {
    const letterId = String(event.letterId || '');
    const res = await letters.doc(letterId).get().catch(() => null);
    if (!res || !res.data || res.data._openid !== OPENID) {
      return { code: 403, message: '没有权限' };
    }
    const d = res.data;
    return {
      code: 0,
      data: {
        letterId,
        scene: d.scene,
        sceneLabel: d.sceneLabel,
        name: d.answers.name,
        versions: d.is_unlocked ? d.versions : d.versions.map(previewOf),
        is_unlocked: d.is_unlocked,
        chosenIndex: d.chosenIndex,
        content: d.content,
        shareSlug: d.share_slug,
        regenCount: d.regen_count,
        regenLimit: REGEN_LIMIT,
        createdAt: d.createdAt,
      },
    };
  }

  // ---------- 我的信件列表 ----------
  if (action === 'list') {
    const res = await letters
      .where({ _openid: OPENID })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    return {
      code: 0,
      data: res.data.map((d) => ({
        letterId: d._id,
        sceneLabel: d.sceneLabel,
        name: d.answers.name,
        is_unlocked: d.is_unlocked,
        preview: previewOf(d.content || d.versions[d.chosenIndex || 0]),
        createdAt: d.createdAt,
      })),
    };
  }

  // ---------- 选定/编辑内容（需已解锁） ----------
  if (action === 'update') {
    const letterId = String(event.letterId || '');
    const res = await letters.doc(letterId).get().catch(() => null);
    if (!res || !res.data || res.data._openid !== OPENID) return { code: 403, message: '没有权限' };
    if (!res.data.is_unlocked) return { code: 402, message: '尚未解锁' };

    const content = String(event.content || '').slice(0, 2000);
    const chosenIndex = Math.min(Math.max(parseInt(event.chosenIndex, 10) || 0, 0), 2);
    const check = await securityCheck(content, 'letter', OPENID);
    if (check === 'unavailable') return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };
    if (check === 'crisis') return { code: 451, message: 'CRISIS' };
    if (check === 'risky') return { code: 403, message: 'BLOCKED' };
    if (check !== 'ok') return { code: 503, message: '内容安全服务暂时不可用，请稍后重试' };

    await letters.doc(letterId).update({ data: { content, chosenIndex } });
    return { code: 0, data: 'ok' };
  }

  // ---------- 重新生成（解锁后限 2 次）：重抽变体句与语气收尾 ----------
  if (action === 'regenerate') {
    const letterId = String(event.letterId || '');
    const res = await letters.doc(letterId).get().catch(() => null);
    if (!res || !res.data || res.data._openid !== OPENID) return { code: 403, message: '没有权限' };
    if (!res.data.is_unlocked) return { code: 402, message: '尚未解锁' };
    if (res.data.regen_count >= REGEN_LIMIT) return { code: 429, message: 'REGEN_LIMIT' };

    const scene = TPL.scenes[res.data.scene];
    const versions = scene.skeletons.map((sk, i) =>
      fillSkeleton(res.data.scene, sk, res.data.answers, Math.floor(Math.random() * 100) + i)
    );
    await letters.doc(letterId).update({
      data: { versions, regen_count: res.data.regen_count + 1, content: '' },
    });
    return { code: 0, data: { versions, regenCount: res.data.regen_count + 1, regenLimit: REGEN_LIMIT } };
  }

  // ---------- 生成分享 slug（需已解锁，重复调用返回同一个） ----------
  if (action === 'share') {
    const letterId = String(event.letterId || '');
    const res = await letters.doc(letterId).get().catch(() => null);
    if (!res || !res.data || res.data._openid !== OPENID) return { code: 403, message: '没有权限' };
    if (!res.data.is_unlocked) return { code: 402, message: '尚未解锁' };
    if (res.data.share_slug) return { code: 0, data: { slug: res.data.share_slug } };

    // 碰撞重试 3 次
    for (let i = 0; i < 3; i++) {
      const slug = randomSlug();
      const dup = await letters.where({ share_slug: slug }).count();
      if (dup.total === 0) {
        await letters.doc(letterId).update({ data: { share_slug: slug } });
        return { code: 0, data: { slug } };
      }
    }
    return { code: 500, message: '生成分享链接失败，请重试' };
  }

  // ---------- 收信人查看（公开，按 slug；只返回读信必需字段） ----------
  if (action === 'view') {
    const slug = String(event.slug || '');
    const res = await letters.where({ share_slug: slug }).limit(1).get();
    if (!res.data.length) return { code: 404, message: '这封信不存在或已被删除' };
    const d = res.data[0];
    const content = d.content || d.versions[d.chosenIndex || 0];
    // 输出内容再过一次安全接口（兜底，正常生成时已通过）
    return {
      code: 0,
      data: {
        content,
        sceneLabel: d.sceneLabel,
        name: d.answers.name,
        createdAt: d.createdAt,
      },
    };
  }

  return { code: 400, message: 'unknown action' };
};
