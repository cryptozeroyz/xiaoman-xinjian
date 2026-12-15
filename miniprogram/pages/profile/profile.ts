// 我的页：账号状态（积分/会员）、内容入口、数据管理、合规信息。
import { call } from '../../services/cloud';
import { AI_MODEL_INFO } from '../../config/ai';
import { ADMIN_OPENIDS } from '../../config/admin';
import { RECORD_NUMBER } from '../../config/legal';

Page({
  data: {
    plan: 'free',
    isPlus: false,
    plusExpireStr: '',
    credits: 0,
    usedToday: 0,
    dailyLimit: 3,
    isAdmin: false, // 运营者才显示「运营看板」入口
    recordNumber: RECORD_NUMBER, // 小程序备案号（备案完成后在 config/legal.ts 填写）
    modelInfo: AI_MODEL_INFO, // 开启 AI 后展示模型名称与备案号（合规要求，预留位）
  },

  onShow() {
    this.refresh();
  },

  async refresh() {
    // 运营者判断：静默登录完成后才能拿到 openid，所以每次 onShow 都重算一次
    const openid = (getApp().globalData && getApp().globalData.openid) || '';
    this.setData({ isAdmin: !!openid && ADMIN_OPENIDS.includes(openid) });
    try {
      const [info, creditInfo]: any[] = await Promise.all([
        call('user'),
        call('credits', { action: 'get' }).catch(() => null),
      ]);
      let plusExpireStr = '';
      if (info.isPlus && info.plusExpiresAt) {
        const d = new Date(info.plusExpiresAt);
        plusExpireStr = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
      }
      this.setData({
        plan: info.plan,
        isPlus: info.isPlus,
        plusExpireStr,
        credits: creditInfo ? creditInfo.credits : info.credits,
        usedToday: info.usedToday,
        dailyLimit: info.isPlus ? '不限' : info.dailyLimit,
      });
    } catch (e) {
      // 云函数未部署时静默失败，页面显示默认值
    }
  },

  goPricing() {
    wx.navigateTo({ url: '/pages/pricing/pricing' });
  },

  goLetters() {
    wx.navigateTo({ url: '/pages/letters/letters' });
  },

  goWeekly() {
    wx.navigateTo({ url: '/pages/weekly/weekly' });
  },

  goData() {
    wx.navigateTo({ url: '/pages/data/data' });
  },

  goAgreement() {
    wx.navigateTo({ url: '/pages/agreement/agreement' });
  },

  goStats() {
    wx.navigateTo({ url: '/pages/stats/stats' });
  },
});
