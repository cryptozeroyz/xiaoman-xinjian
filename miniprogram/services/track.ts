// 埋点服务：内存+本地缓存队列，攒够一批或退出前批量上报到 track 云函数。
// 隐私红线：打点只允许携带动作元数据（心情、模板 id、计数等），
// 任何页面都不准把用户输入的原文传进来。
import { call } from './cloud';

const STORAGE_KEY = 'trackQueue';
const FLUSH_SIZE = 10; // 攒够 10 条就上报一次
const MAX_QUEUE = 200; // 队列上限，防长期离线时无限膨胀

let queue: any[] = [];
try {
  queue = wx.getStorageSync(STORAGE_KEY) || [];
} catch (e) {
  queue = [];
}

export function track(event: string, data: Record<string, any> = {}) {
  queue.push({ event, data, ts: Date.now() });
  queue = queue.slice(-MAX_QUEUE);
  wx.setStorageSync(STORAGE_KEY, queue);
  if (queue.length >= FLUSH_SIZE) flushTrack();
}

let flushing = false;
export async function flushTrack() {
  if (flushing || queue.length === 0) return;
  flushing = true;
  const batch = queue;
  queue = [];
  wx.setStorageSync(STORAGE_KEY, queue);
  try {
    await call('track', { action: 'report', events: batch });
  } catch (e) {
    // 上报失败放回队首，下次再试
    queue = batch.concat(queue).slice(-MAX_QUEUE);
    wx.setStorageSync(STORAGE_KEY, queue);
  } finally {
    flushing = false;
  }
}

export function clearTrack() {
  queue = [];
  wx.removeStorageSync(STORAGE_KEY);
}

// 耗时打点辅助：记录从 startTime 到现在的毫秒数
export function durationSince(startTime: number): number {
  return Date.now() - startTime;
}
