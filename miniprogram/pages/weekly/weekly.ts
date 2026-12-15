// 我的周信页：往期信件列表（信封样式 + 未读标记）→ 点开像拆信一样阅读。
// 信末附一张「本周治愈卡片」（按本周主导心情从文案库抽取），方便保存分享。
import { call } from '../../services/cloud';
import { track } from '../../services/track';
import { QR_CODE_URL } from '../../config/env';
import { loadKaiFont } from '../../services/font';

Page({
  data: {
    view: 'list', // list / read
    letters: [] as any[],
    loading: true,
    // 当前阅读的信
    current: null as any,
    weekRange: '',
    cardText: '',
    fontFamily: 'serif',
    qrUrl: QR_CODE_URL, // 正式小程序码（未配置则画占位框）
  },

  onShow() {
    this.load();
    if (this.data.fontFamily === 'serif') {
      loadKaiFont((fontFamily) => this.setData({ fontFamily }));
    }
  },

  async load() {
    try {
      const res: any = await call('weekly', { action: 'list' });
      const letters = res.map((d: any) => ({
        ...d,
        range: `${this.fmt(d.weekStart)} – ${this.fmt(d.weekEnd)}`,
      }));
      this.setData({ letters, loading: false });
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  fmt(dateStr: string) {
    const d = new Date(dateStr);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  },

  // 拆开一封
  async open(e: any) {
    const letterId = e.currentTarget.dataset.id;
    try {
      const res: any = await call('weekly', { action: 'get', letterId });
      this.setData({
        view: 'read',
        current: res,
        weekRange: `${this.fmt(res.weekStart)} – ${this.fmt(res.weekEnd)}`,
      });
      track('weekly_read', { letterId });
      // 取本周卡片文案（按本周主导心情）
      const card: any = await call('card', { action: 'pickText', mood: res.dominantMood });
      this.setData({ cardText: card.content });
      this.load(); // 刷新未读标记
    } catch (err) {
      wx.showToast({ title: '打开失败，请稍后再试', icon: 'none' });
    }
  },

  backToList() {
    this.setData({ view: 'list', current: null, cardText: '' });
  },

  // 默认分享（ch 参数用于分享归因；周信内容属隐私，只分享产品入口）
  onShareAppMessage() {
    track('weekly_share');
    return {
      title: '每周日晚，有一封信写给这一周的你',
      path: '/pages/home/home?ch=weekly',
    };
  },

  // 保存本周卡片到相册
  async saveCard() {
    const comp: any = this.selectComponent('#weeklyCard');
    try {
      const filePath = await comp.exportImage();
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => {
          wx.showToast({ title: '已保存到相册', icon: 'none' });
          track('weekly_card_save');
        },
        fail: (err: any) => {
          if (String(err.errMsg || '').includes('auth')) {
            wx.showModal({
              title: '需要相册权限',
              content: '打开设置允许保存图片后，就能把卡片收进相册了。',
              confirmText: '去设置',
              success: (r) => r.confirm && wx.openSetting(),
            });
          }
        },
      });
    } catch (e) {
      wx.showToast({ title: '保存失败，请再试一次', icon: 'none' });
    }
  },
});
