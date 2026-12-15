// 全局入口：初始化云开发并静默登录（不打扰用户，不要手机号）。
import { CLOUD_ENV_ID } from './config/env';
import { track, flushTrack } from './services/track';

App({
  globalData: {
    openid: '', // 静默登录拿到的用户标识，只存在内存里
  },

  onLaunch(options: any) {
    if (!wx.cloud) {
      console.error('当前微信版本过低，请升级后使用（需要支持云开发的基础库）');
      return;
    }
    wx.cloud.init({
      env: CLOUD_ENV_ID, // 云开发环境 ID，部署前必须在 config/env.ts 里替换
      traceUser: true,
    });
    this.silentLogin();

    track('app_launch');
    // 分享归因：通过分享卡片/信件进入小程序时，路径里带有 ch 参数
    const ch = options && options.query && options.query.ch;
    if (ch) track('share_landing', { ch });
  },

  // 微信静默登录：通过云函数换取 openid，全程无弹窗
  silentLogin() {
    wx.cloud
      .callFunction({ name: 'login' })
      .then((res: any) => {
        const data = (res.result && res.result.data) || {};
        this.globalData.openid = data.openid || '';
        if (data.isNew) track('user_new'); // 新用户注册（漏斗起点）
      })
      .catch((err: any) => {
        // 失败不阻塞使用，各页面调用服务时会自然重试
        console.warn('静默登录失败，稍后会自动重试', err);
      });
  },

  // 退到后台时把攒下的埋点事件发出去
  onHide() {
    flushTrack();
  },
});
