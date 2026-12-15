// 卡片页主流程：选心情 → 安全检测 → 生成 → 换模板 → 保存 / 分享。
import { call } from '../../services/cloud';
import { guardText } from '../../services/security';
import { track } from '../../services/track';
import { LIMIT_COPY, BLOCKED_COPY, SECURITY_UNAVAILABLE_COPY } from '../../config/wording';
import { QR_CODE_URL } from '../../config/env';
import { loadKaiFont } from '../../services/font';
import { CARD_TEMPLATES } from '../../data/card-templates';

const RECENT_KEY = 'recentCardIds'; // 最近见过的文案 id，避免短期重复

Page({
  data: {
    step: 'pick', // pick（选心情）/ result（看卡片）
    moods: [] as string[],
    freeText: '',
    generating: false,
    content: '',
    templateId: 1,
    templates: CARD_TEMPLATES, // 与 card-canvas 组件共用同一份模板表
    fontFamily: 'serif', // 开源字体加载成功后切换
    remaining: 3, // 今日剩余张数
    watermark: true, // 免费版必带水印；Plus 会员去水印（由卡片接口返回）
    shareImage: '', // 分享卡片的预览图（当前卡片的导出图，生成后异步产出）
    qrUrl: QR_CODE_URL, // 正式小程序码（未配置则画占位框）
  },

  onLoad() {
    this.loadFonts();
  },

  onReady() {
    // canvas 组件用 wx:if 按需挂载（旧版 canvas 是原生组件，
    // 用 hidden 隐藏时仍会浮在页面上拦截触摸事件），此处无需再取模板
  },

  // 加载可商用开源字体（霞鹜文楷）；未配置则用系统衬线体，不影响功能
  loadFonts() {
    loadKaiFont((fontFamily) => this.setData({ fontFamily }));
  },

  onMoodChange(e: any) {
    this.setData({ moods: e.detail.selected });
  },

  onTextInput(e: any) {
    this.setData({ freeText: e.detail.value });
  },

  async generate() {
    const { moods, freeText, generating } = this.data;
    if (generating) return;
    if (moods.length === 0) {
      wx.showToast({ title: '先选一个心情吧', icon: 'none' });
      return;
    }
    this.setData({ generating: true });
    track('card_generate_start', { moods });
    const genStart = Date.now(); // 性能监控：生成耗时计入埋点

    try {
      // 第一步：内容安全检测（危机词 → 关怀页；违规 → 温和提示）
      const guard = await guardText(freeText, 'card');
      if (guard === 'crisis') {
        this.setData({ generating: false });
        wx.redirectTo({ url: '/pages/care/care' });
        return;
      }
      if (guard === 'error') {
        this.setData({ generating: false });
        wx.showToast({ title: SECURITY_UNAVAILABLE_COPY, icon: 'none' });
        return;
      }
      if (guard === 'blocked') {
        this.setData({ generating: false });
        wx.showToast({ title: BLOCKED_COPY, icon: 'none' });
        return;
      }

      // 第二步：生成（AI_ENABLED=false 时走服务端内置文案库）
      const recentIds: string[] = wx.getStorageSync(RECENT_KEY) || [];
      const res: any = await call('card', { moodTags: moods, text: freeText, recentIds });

      // 记录见过的文案 id，防短期重复（只保留最近 12 条）
      wx.setStorageSync(RECENT_KEY, [...recentIds, res.textId].slice(-12));

    this.setData(
      {
        step: 'result',
        content: res.content,
        remaining: res.dailyLimit - res.usedToday,
        watermark: !res.isPlus, // Plus 会员去水印
        generating: false,
      },
      () => {
        // setData 完成后强制重绘一次，确保画布从隐藏恢复时内容正确
        const comp: any = this.selectComponent('#cardCanvas');
        if (comp && comp.draw) comp.draw();
        // 等画布绘制完成后，异步产出分享预览图（不阻塞用户操作）
        setTimeout(() => this.refreshShareImage(), 500);
      }
    );
    track('card_generate_success', { moods, textId: res.textId, dur_ms: Date.now() - genStart });
    } catch (err: any) {
      this.setData({ generating: false });
      if (err && err.code === 429) {
        // 每日限额：克制提示，不在这里推销付费
        this.setData({ remaining: 0 });
        wx.showToast({ title: LIMIT_COPY, icon: 'none' });
      } else if (err && err.code === 451) {
        wx.redirectTo({ url: '/pages/care/care' });
      } else if (err && err.code === 403) {
        wx.showToast({ title: BLOCKED_COPY, icon: 'none' });
      } else {
        wx.showToast({ title: err.message || '生成失败，请稍后再试', icon: 'none' });
      }
    }
  },

  switchTemplate(e: any) {
    const id = e.currentTarget.dataset.id;
    this.setData({ templateId: id });
    track('card_template_switch', { id });
    // 模板切换后分享图也要跟着换（等重绘完成再导出）
    setTimeout(() => this.refreshShareImage(), 600);
  },

  // 异步产出当前卡片的图片路径，用作分享预览图（静默失败则用默认分享样式）
  refreshShareImage() {
    const comp: any = this.selectComponent('#cardCanvas');
    if (!comp || !comp.exportImage) return;
    comp
      .exportImage()
      .then((path: string) => this.setData({ shareImage: path }))
      .catch(() => {});
  },

  // 保存图片到相册（处理用户拒绝授权的情况）
  async saveImage() {
    const comp: any = this.selectComponent('#cardCanvas');
    try {
      const filePath = await comp.exportImage();
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => {
          wx.showToast({ title: '已保存到相册', icon: 'none' });
          track('card_save', { templateId: this.data.templateId });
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

  // 再来一张：回到选心情（保留已选心情，方便直接再生成）
  again() {
    this.setData({ step: 'pick', content: '' });
  },

  // 联动提示（克制设计：只在结果页出现一个、可自然忽略）：
  // 把此刻的心情带进日记，预填心情标签
  goDiaryWithMood() {
    const mood = this.data.moods[0];
    if (mood) {
      wx.setStorageSync('diaryPrefillMood', mood);
    }
    track('link_card_to_diary', { mood });
    wx.switchTab({ url: '/pages/diary/diary' });
  },

  // 分享给微信好友：预览图就是当前这张卡片本身（ch 参数用于分享归因）
  onShareAppMessage() {
    track('card_share', { templateId: this.data.templateId });
    return {
      title: '给你一张小卡片，关于此刻的心情',
      path: '/pages/home/home?ch=card',
      imageUrl: this.data.shareImage || undefined,
    };
  },
});
