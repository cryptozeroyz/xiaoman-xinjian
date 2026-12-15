// ============ 定价配置 ============
// 当前正式版不开放支付、广告和会员；以下付费结构保留给后续开放时使用。
// 入口开关位于 config/pay.ts 与 config/ads.ts，改动前请先确认主体资格。
// 单位：分（微信支付/虚拟支付都以分为单位）
export const PRICING = {
  // 单封信（也可用积分抵扣：1 积分 = 1 封信）
  singleLetter: { price: 990, label: '¥9.9' },
  // 积分包：积分永不过期
  creditPacks: [
    { id: 'pack3', credits: 3, price: 1990, label: '¥19.9' },
    { id: 'pack12', credits: 12, price: 4990, label: '¥49.9' },
  ],
  // 会员（虚拟支付中的「有效期道具」）
  plus: {
    monthly: { price: 990, label: '¥9.9/月' },
    benefits: ['无限卡片去水印', '每周一封信', '完整日记历史', '每月赠送 3 积分'],
  },
  // 免费版权益
  free: {
    dailyCards: 3,
    diaryDays: 7,
    benefits: ['每天 3 张治愈卡片', '最近 7 天日记', '信件免费预览', '每天自动赠送 10 积分'],
  },
  // 每天首次打开自动赠送 10 积分，与 credits 云函数保持一致
  dailyGiftCredits: 10,
  // 新用户见面礼：注册即送 1 积分（首封信免费体验）
  newUserGiftCredits: 1,
};
