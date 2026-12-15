// 写信主流程：选场景 → 逐题引导（一次一题）→ 三版本预览 → 积分解锁。
// 设计红线：绝不在用户刚写完倾诉内容时弹付费墙——
// 付费提示只出现在「查看完整版本」这个明确的价值点上。
import { call } from '../../services/cloud';
import { guardText } from '../../services/security';
import { watchRewardedAd } from '../../services/ads';
import { track } from '../../services/track';
import { LETTER_SCENES, LetterScene } from '../../data/letter-scenes';
import { BLOCKED_COPY, SECURITY_UNAVAILABLE_COPY } from '../../config/wording';
import { AD_ENTRY_ENABLED } from '../../config/ads';
import { PAY_ENABLED } from '../../config/pay';

Page({
  data: {
    step: 'scene', // scene / qa / versions
    scenes: LETTER_SCENES,
    scene: null as LetterScene | null,
    // 逐题引导：前 3 题来自场景配置，第 4 题是语气选择
    qIndex: 0,
    answers: { name: '', detail: '', heart: '', tone: '温柔' },
    currentInput: '',
    generating: false,
    // 版本预览
    letterId: '',
    previews: [] as string[],
    unlocking: false,
  },

  onLoad(options: any) {
    // 支持「我的信件」里点未解锁的信继续：直接恢复到版本预览
    if (options && options.id) {
      this.resume(options.id);
    }
  },

  async resume(letterId: string) {
    try {
      const res: any = await call('letter', { action: 'get', letterId });
      this.setData({
        step: 'versions',
        letterId,
        previews: res.versions, // 未解锁时服务端只返回前两句
      });
    } catch (e) {
      wx.showToast({ title: '这封信找不到了', icon: 'none' });
    }
  },

  // ---------- 第一步：选场景 ----------
  pickScene(e: any) {
    const id = e.currentTarget.dataset.id;
    const scene = LETTER_SCENES.find((s) => s.id === id) || null;
    this.setData({
      scene,
      step: 'qa',
      qIndex: 0,
      answers: { name: '', detail: '', heart: '', tone: (scene && scene.tones[0]) || '温柔' },
      currentInput: '',
    });
    track('letter_scene_pick', { scene: id });
  },

  // ---------- 第二步：逐题引导 ----------
  onAnswerInput(e: any) {
    this.setData({ currentInput: e.detail.value });
  },

  nextQuestion() {
    const scene = this.data.scene as LetterScene;
    const q = scene.questions[this.data.qIndex];
    const value = this.data.currentInput.trim();
    if (!value) {
      wx.showToast({ title: '写一点吧，哪怕几个字', icon: 'none' });
      return;
    }
    const answers: any = { ...this.data.answers, [q.key]: value };
    if (this.data.qIndex + 1 < scene.questions.length) {
      this.setData({ qIndex: this.data.qIndex + 1, answers, currentInput: '' });
    } else {
      // 文字题答完，进入语气选择（qIndex 指向最后一关）
      this.setData({ qIndex: this.data.qIndex + 1, answers });
    }
  },

  prevQuestion() {
    if (this.data.qIndex === 0) {
      this.setData({ step: 'scene' });
      return;
    }
    const scene = this.data.scene as LetterScene;
    const prevIndex = this.data.qIndex - 1;
    // 回到上一题时，把它之前的答案放回输入框
    const prevKey = prevIndex < scene.questions.length ? scene.questions[prevIndex].key : '';
    this.setData({
      qIndex: prevIndex,
      currentInput: prevKey ? (this.data.answers as any)[prevKey] : '',
    });
  },

  pickTone(e: any) {
    this.setData({ 'answers.tone': e.currentTarget.dataset.tone });
  },

  // ---------- 提交生成 ----------
  async submit() {
    if (this.data.generating) return;
    this.setData({ generating: true });
    const { scene, answers } = this.data;
    track('letter_generate_start', { scene: scene && scene.id });

    try {
      // 内容安全：三个文字答案逐一过守门员（危机词 → 关怀页）
      for (const text of [answers.name, answers.detail, answers.heart]) {
        const guard = await guardText(text, 'letter');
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
      }

      const res: any = await call('letter', { action: 'generate', scene: scene!.id, answers });
      this.setData({
        step: 'versions',
        letterId: res.letterId,
        previews: res.previews,
        generating: false,
      });
      track('letter_generate_success', { scene: scene!.id });
    } catch (err: any) {
      this.setData({ generating: false });
      if (err && err.code === 451) {
        wx.redirectTo({ url: '/pages/care/care' });
      } else if (err && err.code === 403) {
        wx.showToast({ title: BLOCKED_COPY, icon: 'none' });
      } else {
        wx.showToast({ title: err.message || '生成失败，请稍后再试', icon: 'none' });
      }
    }
  },

  // ---------- 解锁 ----------
  async unlock() {
    if (this.data.unlocking) return;
    this.setData({ unlocking: true });
    try {
      await call('letter', { action: 'unlock', letterId: this.data.letterId });
      track('letter_unlock', { letterId: this.data.letterId });
      // 解锁成功，进入详情页（编辑 / 导出 / 分享）
      wx.redirectTo({ url: `/pages/letter-detail/letter-detail?id=${this.data.letterId}` });
    } catch (err: any) {
      if (err && err.code === 402) {
        this.setData({ unlocking: false });
        const choices: string[] = [];
        const actions: Array<'ad' | 'pay' | 'cancel'> = [];
        if (AD_ENTRY_ENABLED) {
          choices.push('看视频免费得 1 积分');
          actions.push('ad');
        }
        if (PAY_ENABLED) {
          choices.push('购买积分包');
          actions.push('pay');
        }
        if (!choices.length) {
          wx.showModal({
            title: '积分不足',
            content: '今日积分已用完。每天首次打开小程序会自动赠送 10 积分，明天再来；你仍可免费生成信件预览。',
            showCancel: false,
          });
          return;
        }
        choices.push('再想想');
        actions.push('cancel');
        wx.showActionSheet({
          itemList: choices,
          success: async (r) => {
            const action = actions[r.tapIndex];
            if (action === 'ad') {
              const finished = await watchRewardedAd();
              if (!finished) return;
              try {
                await call('credits', { action: 'earn' });
                wx.showToast({ title: '已获得 1 积分', icon: 'none' });
                this.unlock();
              } catch (e: any) {
                if (e && e.code === 429) {
                  wx.showToast({ title: '今天的视频积分领完啦，明天再来', icon: 'none' });
                }
              }
            } else if (action === 'pay') {
              wx.navigateTo({ url: '/pages/pricing/pricing' });
            }
          },
        });
      } else {
        wx.showToast({ title: err.message || '解锁失败，请稍后再试', icon: 'none' });
      }
    } finally {
      this.setData({ unlocking: false });
    }
  },
});
