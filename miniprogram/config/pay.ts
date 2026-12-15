// ============ 虚拟支付配置（个人主体道具直购） ============
// 正式版暂不上线支付与会员；相关商品和云函数保留，后续开放时再开启。
// 商品与 cloudfunctions/pay/products.json 一一对应（id 相同）；
// 价格（分）必须与 MP 后台「道具管理」里创建的道具价格完全一致。
export const PAY_ENABLED = false;
export const PLUS_ENABLED = false;

export interface PayProduct {
  id: string; // 商品 key，与云函数 products.json 对应
  name: string;
  desc: string;
  priceLabel: string;
  kind: 'credits' | 'plus';
}

export const PAY_PRODUCTS: PayProduct[] = [
  { id: 'plus_month', name: 'Plus 会员', desc: '31 天 · 含 3 积分 · 无限卡片去水印、每周信、完整日记', priceLabel: '¥9.9', kind: 'plus' },
  { id: 'pack12', name: '积分大包', desc: '12 积分 · 永不过期', priceLabel: '¥49.9', kind: 'credits' },
  { id: 'pack3', name: '积分小包', desc: '3 积分 · 永不过期', priceLabel: '¥19.9', kind: 'credits' },
  { id: 'letter1', name: '单封信', desc: '1 积分 · 解锁一封完整的信', priceLabel: '¥9.9', kind: 'credits' },
];

// 退款与费率说明（合规要求展示）：Android 退款 180 天内退手续费，iOS 需通过 App Store 申请
export const PAY_NOTICE =
  '虚拟商品支付成功后即时到账。安卓端如需退款请联系我们或在订单页申请；iOS 端退款需通过 App Store 申请。';
