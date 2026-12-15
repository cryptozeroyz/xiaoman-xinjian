// 信件详情页：解锁后的完整体验——版本切换、编辑、重新生成（限次）、
// 导出信纸图片、生成送给 TA 的分享。
import { call } from '../../services/cloud';
import { guardText } from '../../services/security';
import { track } from '../../services/track';
import { BLOCKED_COPY, SECURITY_UNAVAILABLE_COPY } from '../../config/wording';
import { QR_CODE_URL } from '../../config/env';
import { loadKaiFont } from '../../services/font';

Page({
  data: {
    letterId: '',
    sceneLabel: '',
    name: '',
    versions: [] as string[],
    chosenIndex: 0,
    editing: false,
    editText: '',
    displayText: '', // 当前展示（可能是用户编辑过的）全文
    shareSlug: '',
    regenCount: 0,
    regenLimit: 2,
    saving: false,
    fontFamily: 'serif',
    qrUrl: QR_CODE_URL, // 正式小程序码（未配置则画占位框）
    dateStr: '',
  },

  onLoad(options: any) {
    this.setData({ letterId: (options && options.id) || '' });
    loadKaiFont((fontFamily) => this.setData({ fontFamily }));
    this.load();
  },

  async load() {
    try {
      const res: any = await call('letter', { action: 'get', letterId: this.data.letterId });
      const d = new Date(res.createdAt);
      this.setData({
        sceneLabel: res.sceneLabel,
        name: res.name,
        versions: res.versions,
        chosenIndex: res.chosenIndex || 0,
        displayText: res.content || res.versions[res.chosenIndex || 0],
        shareSlug: res.shareSlug || '',
        regenCount: res.regenCount || 0,
        regenLimit: res.regenLimit,
        dateStr: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`,
      });
      // 提前生成分享 slug：否则用户点转发时异步获取会来不及，
      // onShareAppMessage 是同步取值的（分享是幂等的，重复调用返回同一个 slug）
      this.prepareShare().catch(() => {});
    } catch (e) {
      wx.showToast({ title: '信件加载失败', icon: 'none' });
    }
  },

  // 切换版本（切换未保存的编辑会丢弃，先提示）
  switchVersion(e: any) {
    const index = e.currentTarget.dataset.index;
    if (this.data.editing) {
      wx.showToast({ title: '先保存或退出编辑', icon: 'none' });
      return;
    }
    this.setData({
      chosenIndex: index,
      displayText: this.data.versions[index],
    });
    this.persistChoice(index, this.data.versions[index]);
  },

  async persistChoice(index: number, content: string) {
    try {
      await call('letter', { action: 'update', letterId: this.data.letterId, chosenIndex: index, content });
    } catch (e) {
      // 静默失败不影响浏览，下次保存会重试
    }
  },

  // ---------- 编辑 ----------
  startEdit() {
    this.setData({ editing: true, editText: this.data.displayText });
  },

  onEditInput(e: any) {
    this.setData({ editText: e.detail.value });
  },

  cancelEdit() {
    this.setData({ editing: false, editText: '' });
  },

  async saveEdit() {
    const text = this.data.editText.trim();
    if (!text) {
      wx.showToast({ title: '内容不能为空', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    // 编辑后的内容同样过安全守门员
    const guard = await guardText(text, 'letter');
    if (guard === 'crisis') {
      this.setData({ saving: false });
      wx.redirectTo({ url: '/pages/care/care' });
      return;
    }
    if (guard === 'error') {
      this.setData({ saving: false });
      wx.showToast({ title: SECURITY_UNAVAILABLE_COPY, icon: 'none' });
      return;
    }
    if (guard === 'blocked') {
      this.setData({ saving: false });
      wx.showToast({ title: BLOCKED_COPY, icon: 'none' });
      return;
    }
    try {
      await call('letter', {
        action: 'update',
        letterId: this.data.letterId,
        chosenIndex: this.data.chosenIndex,
        content: text,
      });
      this.setData({ displayText: text, editing: false, saving: false });
      wx.showToast({ title: '已保存', icon: 'none' });
    } catch (err: any) {
      this.setData({ saving: false });
      if (err && err.code === 451) {
        wx.redirectTo({ url: '/pages/care/care' });
      } else {
        wx.showToast({ title: err.message || '保存失败', icon: 'none' });
      }
    }
  },

  // ---------- 重新生成（限次） ----------
  async regenerate() {
    const left = this.data.regenLimit - this.data.regenCount;
    wx.showModal({
      title: '换个写法',
      content: `会重新写三个版本（当前内容不保留），还可以使用 ${left} 次。`,
      confirmText: '换一换',
      cancelText: '算了',
      success: async (r) => {
        if (!r.confirm) return;
        try {
          const res: any = await call('letter', { action: 'regenerate', letterId: this.data.letterId });
          this.setData({
            versions: res.versions,
            regenCount: res.regenCount,
            chosenIndex: 0,
            displayText: res.versions[0],
          });
          track('letter_regen', { letterId: this.data.letterId });
        } catch (err: any) {
          wx.showToast({ title: err.code === 429 ? '换写次数用完啦' : '生成失败，请稍后再试', icon: 'none' });
        }
      },
    });
  },

  // ---------- 导出信纸 ----------
  async exportPaper() {
    wx.showLoading({ title: '正在写信纸…', mask: true });
    try {
      const comp: any = this.selectComponent('#letterPaper');
      const filePath = await comp.exportLetter({
        name: this.data.name,
        sceneLabel: this.data.sceneLabel,
        content: this.data.displayText,
        dateStr: this.data.dateStr,
      });
      wx.hideLoading();
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => {
          wx.showToast({ title: '信纸已存进相册', icon: 'none' });
          track('letter_export', { letterId: this.data.letterId });
        },
        fail: (err: any) => {
          if (String(err.errMsg || '').includes('auth')) {
            wx.showModal({
              title: '需要相册权限',
              content: '打开设置允许保存图片后，就能把信纸收进相册了。',
              confirmText: '去设置',
              success: (r) => r.confirm && wx.openSetting(),
            });
          }
        },
      });
    } catch (e) {
      wx.hideLoading();
      wx.showToast({ title: '导出失败，请再试一次', icon: 'none' });
    }
  },

  // ---------- 分享：生成 slug，转发给 TA ----------
  async prepareShare(): Promise<string> {
    if (this.data.shareSlug) return this.data.shareSlug;
    const res: any = await call('letter', { action: 'share', letterId: this.data.letterId });
    this.setData({ shareSlug: res.slug });
    return res.slug;
  },

  onShareAppMessage() {
    track('letter_share', { letterId: this.data.letterId });
    const slug = this.data.shareSlug;
    return {
      title: `${this.data.name}，有一封给你的信`,
      path: slug ? `/pages/letter-view/letter-view?slug=${slug}&ch=letter` : '/pages/home/home?ch=letter',
    };
  },
});
