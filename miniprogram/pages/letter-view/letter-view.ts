// 收信页：对方点开分享链接看到的页面。
// 信封拆开的动画 → 信件全文。本页无任何广告与付费引导。
import { call } from '../../services/cloud';
import { track } from '../../services/track';

Page({
  data: {
    state: 'loading', // loading / sealed（信封未拆）/ opened（已拆）/ error
    opening: false, // 拆信动画进行中
    name: '',
    sceneLabel: '',
    content: '',
    dateStr: '',
  },

  async onLoad(options: any) {
    const slug = (options && options.slug) || '';
    if (!slug) {
      this.setData({ state: 'error' });
      return;
    }
    try {
      const res: any = await call('letter', { action: 'view', slug });
      const d = new Date(res.createdAt);
      this.setData({
        state: 'sealed',
        name: res.name,
        sceneLabel: res.sceneLabel,
        content: res.content,
        dateStr: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`,
      });
      track('letter_view_open', { slug });
    } catch (e) {
      this.setData({ state: 'error' });
    }
  },

  // 拆信：先播动画，再展示全文
  openEnvelope() {
    if (this.data.opening) return;
    this.setData({ opening: true });
    setTimeout(() => {
      this.setData({ state: 'opened' });
    }, 900); // 与 WXSS 中动画时长一致
  },

  goHome() {
    wx.switchTab({ url: '/pages/home/home' });
  },
});
