// 我的信件列表：本人可见（行级权限），未解锁的可继续解锁流程。
import { call } from '../../services/cloud';

Page({
  data: {
    letters: [] as any[],
    loading: true,
  },

  onShow() {
    this.load();
  },

  async load() {
    try {
      const res: any = await call('letter', { action: 'list' });
      const letters = res.map((d: any) => {
        const t = new Date(d.createdAt);
        return { ...d, timeStr: `${t.getMonth() + 1}月${t.getDate()}日` };
      });
      this.setData({ letters, loading: false });
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  open(e: any) {
    const item = e.currentTarget.dataset.item;
    if (item.is_unlocked) {
      wx.navigateTo({ url: `/pages/letter-detail/letter-detail?id=${item.letterId}` });
    } else {
      // 未解锁：回到写信页的版本预览，继续解锁
      wx.navigateTo({ url: `/pages/letter/letter?id=${item.letterId}` });
    }
  },

  goWrite() {
    wx.navigateTo({ url: '/pages/letter/letter' });
  },
});
