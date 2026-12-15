// 用户协议与隐私政策页：双标签切换，内容来自 config/legal.ts（集中维护）。
import { USER_AGREEMENT, PRIVACY_POLICY } from '../../config/legal';

Page({
  data: {
    tab: 'agreement', // agreement / privacy
    agreement: USER_AGREEMENT,
    privacy: PRIVACY_POLICY,
  },

  switchTab(e: any) {
    this.setData({ tab: e.currentTarget.dataset.tab });
  },
});
