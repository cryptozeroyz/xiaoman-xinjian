// 运营看板页：核心漏斗、用户与成本概览。仅运营者可见（服务端白名单校验）。
import { call } from '../../services/cloud';

Page({
  data: {
    denied: false,
    loading: true,
    days: 7,
    usersTotal: 0,
    crisisTotal: 0,
    tokens: 0,
    cost: 0,
    rows: [] as any[], // [{ event, count, label }]
  },

  // 事件名 → 中文说明（看板可读性）
  onLoad() {
    this.load(7);
  },

  async load(days: number) {
    this.setData({ loading: true });
    try {
      const res: any = await call('stats', { days });
      const labels: Record<string, string> = {
        user_new: '新用户', share_landing: '分享进入',
        home_visit: '首页访问', home_entry_card: '首页→卡片', home_entry_letter: '首页→写信', home_entry_diary: '首页→日记',
        card_generate_start: '卡片生成点击', card_generate_success: '卡片生成成功', card_save: '卡片保存', card_share: '卡片分享',
        link_card_to_diary: '卡片→日记联动',
        diary_save_success: '日记打卡', link_hint_show: '写信提示出现', link_hint_accept: '写信提示接受',
        letter_generate_start: '信件生成点击', letter_generate_success: '信件生成成功', letter_unlock: '信件解锁',
        ad_watch: '广告观看', credit_earn: '积分获得', letter_share: '信件分享', letter_view_open: '收信打开',
        weekly_read: '周信阅读', weekly_card_save: '周信卡片保存',
        crisis_hit: '危机识别触发', data_export: '数据导出', data_delete_all: '数据删除',
      };
      const rows = (res.funnelEvents || []).map((ev: string) => ({
        event: ev,
        label: labels[ev] || ev,
        count: res.funnel[ev] || 0,
      }));
      this.setData({
        loading: false,
        days: res.days,
        rows,
        usersTotal: res.usersTotal,
        crisisTotal: res.crisisTotal,
        tokens: res.tokens,
        cost: res.cost,
      });
    } catch (e: any) {
      this.setData({ loading: false, denied: true });
    }
  },

  switchDays(e: any) {
    this.load(parseInt(e.currentTarget.dataset.days, 10));
  },
});
