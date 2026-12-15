// 首页：零门槛入口，一句话介绍 + 「今天心情如何」直达卡片生成。
import { HOME_TAGLINE, WELCOME_BACK } from '../../config/wording';
import { track } from '../../services/track';

Page({
  data: {
    tagline: HOME_TAGLINE,
    welcomeBack: '', // 老朋友回来时的温柔问候（不用「你怎么才来」式话术）
  },

  onLoad() {
    // 三天以上没来的用户，给一个克制的小问候
    const last = wx.getStorageSync('lastVisitDate') || 0;
    if (last && Date.now() - last > 3 * 24 * 3600 * 1000) {
      this.setData({ welcomeBack: WELCOME_BACK });
    }
    wx.setStorageSync('lastVisitDate', Date.now());
    track('home_visit');
  },

  goCard() {
    track('home_entry_card');
    wx.navigateTo({ url: '/pages/card/card' });
  },

  goLetter() {
    track('home_entry_letter');
    wx.navigateTo({ url: '/pages/letter/letter' });
  },

  // 心事日记（阶段三上线）：tabBar 页面，用 switchTab 跳转
  goDiary() {
    track('home_entry_diary');
    wx.switchTab({ url: '/pages/diary/diary' });
  },

  // 默认分享：首页被转发时的样式（ch 参数用于分享归因）
  onShareAppMessage() {
    track('home_share');
    return {
      title: '小满信笺 · 心事有处寄，生活有小满',
      path: '/pages/home/home?ch=home',
    };
  },
});
