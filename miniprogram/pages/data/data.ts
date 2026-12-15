// 数据管理页：导出我的全部数据（可复制的纯文本）/ 一键删除全部数据。
// 你对自己的数据有完全的决定权——这是合规要求，也是产品承诺。
import { call } from '../../services/cloud';
import { track, flushTrack, clearTrack } from '../../services/track';

// 把导出的结构化数据整理成可读的纯文本
function toReadableText(d: any): string {
  const lines: string[] = [`小满信笺 · 我的数据导出`, `导出时间：${d.exportedAt}`, ''];
  if (d.profile) {
    lines.push(
      `【账号】注册于 ${d.profile.createdAt || '未知'}，当前积分 ${d.profile.credits ?? 0}`,
      `套餐：${d.profile.plan || 'free'}；会员有效期：${d.profile.plusExpiresAt || '无'}；日记存储同意时间：${d.profile.diaryConsentAt || '未同意'}`,
      ''
    );
  }
  const section = (title: string, arr: any[], fmt: (x: any) => string) => {
    lines.push(`【${title}】共 ${arr.length} 条`);
    arr.forEach((x) => lines.push(fmt(x)));
    lines.push('');
  };
  section('治愈卡片', d.cards || [], (x) => `· ${x.createdAt || ''} 心情：${(x.moodTags || []).join('、')}\n我的心事：${x.inputText || '（未填写）'}\n卡片内容：${x.content}`);
  section('信件', d.letters || [], (x) => `· ${x.createdAt || ''} ${x.sceneLabel || ''} 给${x.answers?.name || ''}\n写信素材：${JSON.stringify(x.answers || {})}\n当前内容：${x.content || '（尚未选定）'}\n全部版本：\n${(x.versions || []).join('\n')}`);
  section('日记', d.diary_entries || [], (x) => `· ${x.dateStr || ''} 心情：${x.mood}\n内容：${x.content || '（只记了心情）'}\n回应：${x.ai_reply || ''}`);
  section('周信', d.weekly_letters || [], (x) => `· ${x.weekStart || ''} 一周的信：${x.content || ''}`);
  section('订单', d.orders || [], (x) => `· ${x.createdAt || ''} 订单号：${x.outTradeNo || ''} 商品：${x.productKey || ''} 金额：${((x.amount || 0) / 100).toFixed(2)} 元 状态：${x.status || ''}`);
  section('功能使用记录', d.usage_logs || [], (x) => `· ${x.createdAt || ''} 功能：${x.feature || ''} 详情：${x.detail || ''}`);
  section('危机关怀记录', d.crisis_events || [], (x) => `· ${x.createdAt || ''} 来源：${x.source || ''} 识别方式：${x.layer || ''}（不保存原文）`);
  section('操作记录', d.events || [], (x) => `· ${x.createdAt || ''} 操作：${x.event || ''} 信息：${JSON.stringify(x.data || {})}`);
  return lines.join('\n');
}

Page({
  data: {
    exporting: false,
    exportText: '',
    deleting: false,
  },

  async onExport() {
    if (this.data.exporting) return;
    this.setData({ exporting: true });
    try {
      const res: any = await call('data', { action: 'export' });
      this.setData({ exportText: toReadableText(res), exporting: false });
      track('data_export');
    } catch (e) {
      this.setData({ exporting: false });
      wx.showToast({ title: '导出失败，请稍后再试', icon: 'none' });
    }
  },

  copyExport() {
    wx.setClipboardData({
      data: this.data.exportText,
      success: () => wx.showToast({ title: '已复制，可粘贴保存', icon: 'none' }),
    });
  },

  // 一键删除：两次确认，语气平静不恐吓，但把「不可恢复」说清楚
  onDelete() {
    wx.showModal({
      title: '删除全部数据？',
      content: '将删除你的卡片、信件、日记、周信、订单、使用记录和账号信息，删除后不可恢复。',
      confirmText: '继续',
      cancelText: '再想想',
      success: (r) => {
        if (!r.confirm) return;
        wx.showModal({
          title: '最后确认',
          content: '这一步之后，所有数据都会被永久清除。确定要继续吗？',
          confirmText: '永久删除',
          cancelText: '取消',
          success: async (r2) => {
            if (!r2.confirm) return;
            this.setData({ deleting: true });
            try {
              await flushTrack();
              clearTrack();
              await call('data', { action: 'deleteAll' });
              wx.clearStorageSync();
              this.setData({ deleting: false });
              wx.showModal({
                title: '已删除',
                content: '你的全部数据已经清除。谢谢你曾经的信任。',
                showCancel: false,
                success: () => wx.switchTab({ url: '/pages/home/home' }),
              });
            } catch (e) {
              this.setData({ deleting: false });
              wx.showToast({ title: '删除未完成，请稍后重试', icon: 'none' });
            }
          },
        });
      },
    });
  },
});
