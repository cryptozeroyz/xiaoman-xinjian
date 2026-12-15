// 虚拟支付购买服务：下单 → 拉起支付 → 轮询发货状态。
// 发货以「发货推送」为准（payNotify 函数），前端 success 回调只作轮询起点。
import { call } from './cloud';
import { track } from './track';

export type BuyResult = 'delivered' | 'pending' | 'cancel' | 'fail';

// iOS 端需微信 8.0.68+（官方要求），购买前校验
export function checkIosVersion(): boolean {
  try {
    const device = (wx as any).getDeviceInfo ? (wx as any).getDeviceInfo() : wx.getSystemInfoSync();
    if (device.platform !== 'ios') return true;
    const appBase = (wx as any).getAppBaseInfo ? (wx as any).getAppBaseInfo() : wx.getSystemInfoSync();
    const cur = String(appBase.version || '0.0.0').split('.').map(Number);
    const base = [8, 0, 68];
    for (let i = 0; i < 3; i++) {
      if ((cur[i] || 0) > base[i]) return true;
      if ((cur[i] || 0) < base[i]) break;
    }
    wx.showModal({
      title: '提示',
      content: '请将微信更新至最新版后再进行支付',
      showCancel: false,
    });
    return false;
  } catch (e) {
    return true; // 校验失败不阻断（安卓或老基础库）
  }
}

function wxLogin(): Promise<string> {
  return new Promise((resolve, reject) => {
    wx.login({
      success: (res: any) => (res.code ? resolve(res.code) : reject(new Error('login no code'))),
      fail: reject,
    });
  });
}

function requestVirtualPayment(payData: any): Promise<boolean> {
  return new Promise((resolve) => {
    if (!(wx as any).requestVirtualPayment) {
      wx.showToast({ title: '当前微信版本不支持虚拟支付，请升级', icon: 'none' });
      resolve(false);
      return;
    }
    (wx as any).requestVirtualPayment({
      ...payData,
      success: () => resolve(true),
      fail: (err: any) => {
        // 用户取消也算正常路径，不报错
        console.warn('支付未完成', err);
        resolve(false);
      },
    });
  });
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// 购买主流程。productKey 见 config/pay.ts；返回发货结果供页面提示
export async function buyProduct(productKey: string): Promise<BuyResult> {
  if (!checkIosVersion()) return 'fail';
  track('pay_start', { productKey });
  wx.showLoading({ title: '正在下单…', mask: true });
  try {
    // 1. 拿登录 code（用户态签名需要 sessionKey，由服务端用 code 换取）
    const loginCode = await wxLogin();
    // 2. 服务端下单（生成单号 + 两套签名）
    const res: any = await call('pay', { action: 'createOrder', productKey, loginCode });
    wx.hideLoading();
    // 3. 拉起支付
    const paid = await requestVirtualPayment(res.payData);
    if (!paid) {
      track('pay_cancel', { productKey });
      return 'cancel';
    }
    track('pay_success', { productKey });
    // 4. 轮询发货状态（推送通常 1-3 秒内到达；最多等 ~10 秒）
    for (let i = 0; i < 6; i++) {
      await sleep(1500);
      try {
        const st: any = await call('pay', { action: 'orderStatus', outTradeNo: res.outTradeNo });
        if (st.status === 'delivered') {
          track('pay_delivered', { productKey });
          return 'delivered';
        }
      } catch (e) {
        // 轮询失败继续等
      }
    }
    return 'pending'; // 支付成功但发货稍慢，提示用户稍后刷新
  } catch (e: any) {
    wx.hideLoading();
    console.warn('购买失败', e);
    wx.showToast({ title: (e && e.message) || '购买失败，请稍后再试', icon: 'none' });
    return 'fail';
  }
}
