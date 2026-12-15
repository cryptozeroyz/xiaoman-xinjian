// 内容安全守门员：所有用户输入在「生成」前必须经过这里。
// 三层防线：
//   1. 本地危机关键词（零延迟，命中直接进关怀页，绝不做常规生成）
//   2. 服务端关键词兜底 + 微信内容安全接口 msgSecCheck（在云函数内完成）
// 返回值约定：
//   'ok'      放行
//   'crisis'  命中危机词 → 页面应跳转关怀页，并停止一切付费引导
//   'blocked' 内容审核不通过 → 温和提示用户换种说法
import { call } from './cloud';
import { CRISIS_KEYWORDS } from '../data/crisis-keywords';
import { track } from './track';

export type GuardResult = 'ok' | 'crisis' | 'blocked' | 'error';

// 本地危机检测：对用户可见文本做归一化后匹配
export function hitCrisisKeyword(text: string): boolean {
  if (!text) return false;
  const normalized = text.replace(/[\s，。,.!！?？~～…·、]/g, '');
  return CRISIS_KEYWORDS.some((w) => normalized.includes(w));
}

// 上报危机事件（只记录事件本身，绝不保存用户原文 —— 隐私红线）
async function reportCrisis(source: string) {
  try {
    await call('security', { action: 'reportCrisis', source });
  } catch (e) {
    console.warn('危机事件上报失败（不影响用户看到关怀页）', e);
  }
}

// 生成前的统一入口。source 用于危机事件记录（如 'card' / 'diary' / 'letter'）
export async function guardText(text: string, source: string): Promise<GuardResult> {
  if (!text || !text.trim()) return 'ok';
  // 第一道：本地危机词
  if (hitCrisisKeyword(text)) {
    track('crisis_hit', { source, layer: 'local' });
    reportCrisis(source); // 不 await，别让用户等
    return 'crisis';
  }
  // 第二道：服务端（关键词兜底 + msgSecCheck）
  try {
    const result = await call<'ok' | 'crisis' | 'risky'>('security', { action: 'check', content: text, source });
    if (result === 'crisis') {
      track('crisis_hit', { source, layer: 'server' });
      return 'crisis';
    }
    if (result === 'risky') return 'blocked';
    if (result === 'ok') return 'ok';
    return 'error';
  } catch (e) {
    console.warn('内容安全接口异常，暂停处理', e);
    return 'error';
  }
}
