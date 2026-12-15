// 权益页：积分余额，以及按上线开关展示的购买和看视频得积分入口。
import { PRICING } from '../../config/pricing';
import { AD_ENTRY_ENABLED, DAILY_AD_LIMIT } from '../../config/ads';
import { PAY_ENABLED, PLUS_ENABLED, PAY_PRODUCTS, PAY_NOTICE } from '../../config/pay';
import { watchRewardedAd } from '../../services/ads';
import { buyProduct } from '../../services/pay';
import { call } from '../../services/cloud';
import { track } from '../../services/track';

Page({
  data: {
    pricing: PRICING,
    dailyAdLimit: DAILY_AD_LIMIT,
    credits: 0,
    payEnabled: PAY_ENABLED,
    adEntryEnabled: AD_ENTRY_ENABLED,
    products: PAY_PRODUCTS.filter((item) => PLUS_ENABLED || item.kind !== 'plus'),
    payNotice: PAY_NOTICE,
    buying: false,
  },

  onShow() {
    this.refreshCredits();
  },

  async refreshCredits() {
    try {
      const res: any = await call('credits', { action: 'get' });
      this.setData({ credits: res.credits });
      if (res.grantedToday) {
        wx.showToast({ title: '今日 10 积分已到账', icon: 'none' });
      }
    } catch (e) {
      // 静默失败，显示默认值
    }
  },

  // 购买积分/会员（虚拟支付道具直购）
  async buy(e: any) {
    if (this.data.buying) return;
    const productKey = e.currentTarget.dataset.id as string;
    this.setData({ buying: true });
    try {
      const result = await buyProduct(productKey);
      if (result === 'delivered') {
        wx.showToast({ title: '已到账，谢谢支持', icon: 'none' });
        this.refreshCredits();
      } else if (result === 'pending') {
        wx.showModal({
          title: '支付成功',
          content: '权益正在到账，稍等几秒回来看看就有了。',
          showCancel: false,
        });
      }
      // cancel / fail 已在服务层给出提示，这里不重复打扰
    } finally {
      this.setData({ buying: false });
    }
  },

  // 看视频得积分（免费路径）
  async earnCredit() {
    const finished = await watchRewardedAd();
    if (!finished) return;
    try {
      const res: any = await call('credits', { action: 'earn' });
      this.setData({ credits: res.credits });
      wx.showToast({ title: '已获得 1 积分', icon: 'none' });
      track('credit_earn', { source: 'pricing' });
    } catch (e: any) {
      if (e && e.code === 429) {
        wx.showToast({ title: '今天的视频积分领完啦，明天再来', icon: 'none' });
      } else {
        wx.showToast({ title: '获取失败，请稍后再试', icon: 'none' });
      }
    }
  },
});
