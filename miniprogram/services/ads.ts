// 激励视频广告服务：统一入口，模拟/真实两种模式切换只改 config/ads.ts。
import { AD_ENABLED, REWARDED_VIDEO_UNIT_ID } from '../config/ads';
import { track } from './track';

// 返回 true 表示用户完整看完（或模拟确认），可以发放积分
export function watchRewardedAd(): Promise<boolean> {
  // 模拟模式：流量主开通前，用温和确认框代替广告
  if (!AD_ENABLED) {
    return new Promise((resolve) => {
      wx.showModal({
        title: '模拟广告位',
        content: '正式上线后，这里会播放一段十几秒的短视频，看完即可获得 1 积分。',
        confirmText: '假装看完了',
        cancelText: '先不看',
        success: (r) => {
          track('ad_watch', { simulated: true, finished: !!r.confirm });
          resolve(!!r.confirm);
        },
      });
    });
  }

  // 真实激励视频
  return new Promise((resolve) => {
    if (!wx.createRewardedVideoAd) {
      wx.showToast({ title: '当前微信版本不支持，请升级', icon: 'none' });
      resolve(false);
      return;
    }
    const ad = wx.createRewardedVideoAd({ adUnitId: REWARDED_VIDEO_UNIT_ID });
    const onClose = (res: any) => {
      ad.offClose(onClose);
      ad.offError(onError);
      // 只有完整播放（isEnded）才发放奖励
      track('ad_watch', { simulated: false, finished: !!(res && res.isEnded) });
      resolve(!!(res && res.isEnded));
    };
    const onError = (err: any) => {
      ad.offClose(onClose);
      ad.offError(onError);
      console.warn('广告加载失败', err);
      wx.showToast({ title: '视频暂时没有准备好，稍后再试', icon: 'none' });
      resolve(false);
    };
    ad.onClose(onClose);
    ad.onError(onError);
    ad.show().catch(() => ad.load().then(() => ad.show()).catch(onError));
  });
}
