// 危机关怀页：危机识别触发后唯一的落地页。
// 原则：温暖、不说教、不恐吓、不出现付费引导、不保存用户原文。
import { CARE_COPY } from '../../config/wording';
import { HOTLINES } from '../../config/hotline';

Page({
  data: {
    copy: CARE_COPY,
    hotlines: HOTLINES,
  },

  call(e: any) {
    const number = e.currentTarget.dataset.number;
    wx.makePhoneCall({
      phoneNumber: number,
      fail: () => {
        // 用户取消拨打不算错误，静默处理
      },
    });
  },

  // 一键复制给朋友的开场白，降低开口难度
  copyFriendWords() {
    wx.setClipboardData({
      data: '能陪我说说话吗',
      success: () => wx.showToast({ title: '已复制，发给 TA 吧', icon: 'none' }),
    });
  },

  goBack() {
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack();
    } else {
      wx.switchTab({ url: '/pages/home/home' });
    }
  },
});
