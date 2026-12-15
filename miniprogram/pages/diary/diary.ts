// 心事日记：每日打卡（选心情 + 几句话）→ 模板化回应（被看见式，不分析不建议）
// → 7 天趋势图与高频词 → 历史列表。
// 合规要点：首次写入前必须单独勾选「日记存储同意」；
// 日记严格私密（行级权限），不做连续打卡惩罚，断签回来只说「欢迎回来」。
import { call } from '../../services/cloud';
import { guardText } from '../../services/security';
import { track } from '../../services/track';
import { BLOCKED_COPY, SECURITY_UNAVAILABLE_COPY } from '../../config/wording';

Page({
  data: {
    loading: true,
    // 今日打卡
    mood: '',
    content: '',
    todayEntry: null as any, // { mood, content, reply } 已打卡则有值
    reply: '', // 保存后展示的回应
    saving: false,
    editing: false, // 已打卡后再次编辑
    // 存储同意
    consented: true,
    agreeChecked: false,
    // 趋势与历史
    points: [] as any[],
    keywords: [] as any[],
    history: [] as any[],
    // 联动提示：最近反复提到某个词时，温和提议写信（每天最多出现一次）
    showLinkHint: false,
    linkHintWord: '',
  },

  onShow() {
    // 从卡片页带过来的心情（「记进日记」联动）
    const prefill = wx.getStorageSync('diaryPrefillMood');
    if (prefill) {
      this.setData({ mood: prefill });
      wx.removeStorageSync('diaryPrefillMood');
    }
    this.loadAll();
  },

  async loadAll() {
    try {
      const [today, list, trends]: any[] = await Promise.all([
        call('diary', { action: 'today' }),
        call('diary', { action: 'list' }),
        call('diary', { action: 'trends' }),
      ]);
      const history = list.map((d: any) => {
        const t = new Date(d.createdAt);
        return { ...d, timeStr: `${t.getMonth() + 1}月${t.getDate()}日` };
      });
      this.setData({
        loading: false,
        todayEntry: today.entry,
        reply: today.entry ? today.entry.reply : '',
        consented: today.consented,
        mood: today.entry ? today.entry.mood : this.data.mood,
        content: today.entry ? today.entry.content : '',
        points: trends.points,
        keywords: trends.keywords,
        history,
      });

      // 联动提示（克制设计：出现 3 次以上的高频词才提示；每天最多一次；可一键关闭）
      const kw = trends.keywords && trends.keywords[0];
      const dismissed = wx.getStorageSync('linkHintDismissedDate');
      const todayStr = new Date().toDateString();
      if (kw && kw.count >= 3 && dismissed !== todayStr) {
        this.setData({ showLinkHint: true, linkHintWord: kw.word });
        track('link_hint_show', { word: kw.word });
      }
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  onMoodChange(e: any) {
    const selected = e.detail.selected;
    this.setData({ mood: selected[selected.length - 1] || '' });
  },

  onContentInput(e: any) {
    this.setData({ content: e.detail.value });
  },

  toggleAgree() {
    this.setData({ agreeChecked: !this.data.agreeChecked });
  },

  startEdit() {
    this.setData({ editing: true });
  },

  // 联动：去写信
  goWriteLetter() {
    track('link_hint_accept', { word: this.data.linkHintWord });
    wx.navigateTo({ url: '/pages/letter/letter' });
  },

  // 联动：关闭提示（今天不再出现）
  dismissLinkHint() {
    wx.setStorageSync('linkHintDismissedDate', new Date().toDateString());
    this.setData({ showLinkHint: false });
    track('link_hint_dismiss', { word: this.data.linkHintWord });
  },

  async save() {
    const { mood, content, saving, consented, agreeChecked } = this.data;
    if (saving) return;
    if (!mood) {
      wx.showToast({ title: '先选一个今天的心情', icon: 'none' });
      return;
    }
    if (!consented && !agreeChecked) {
      wx.showToast({ title: '请先阅读并勾选存储说明', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    track('diary_save_start', { mood });

    try {
      // 内容安全守门员（危机词 → 关怀页）
      if (content.trim()) {
        const guard = await guardText(content, 'diary');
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
      }

      const res: any = await call('diary', {
        action: 'save',
        mood,
        content: content.trim(),
        consent: agreeChecked || undefined,
      });
      this.setData({
        saving: false,
        editing: false,
        reply: res.reply,
        todayEntry: { mood, content: content.trim(), reply: res.reply },
        consented: true,
      });
      track('diary_save_success', { mood, updated: res.updated });
      this.loadAll(); // 刷新趋势与历史
    } catch (err: any) {
      this.setData({ saving: false });
      if (err && err.code === 451) {
        wx.redirectTo({ url: '/pages/care/care' });
      } else if (err && err.code === 403 && err.message === 'BLOCKED') {
        wx.showToast({ title: BLOCKED_COPY, icon: 'none' });
      } else {
        wx.showToast({ title: '保存失败，请稍后再试', icon: 'none' });
      }
    }
  },

  // 默认分享（ch 参数用于分享归因）
  onShareAppMessage() {
    track('diary_share');
    return {
      title: '我在记录每天的心情，也想分你一点平静',
      path: '/pages/home/home?ch=diary',
    };
  },
});
