// ============ 广告配置（流量主方案） ============
// AD_ENABLED = false：模拟广告模式。此时「看视频得积分」弹一个确认框代替真实广告，
//   用于流量主开通前（需累计 1000 独立访客）开发调试和冷启动。
// AD_ENABLED = true ：真实激励视频广告。开通流量主后，把广告位 ID 填入下方。
export const AD_ENABLED = false;

// 正式版暂不上线广告，隐藏所有看视频得积分入口；模拟与真实广告服务继续保留。
export const AD_ENTRY_ENABLED = false;

// 激励视频广告位 ID：MP 后台 → 流量主 → 广告位管理 创建后获得，形如 adunit-xxxxxxxx
export const REWARDED_VIDEO_UNIT_ID = '';

// 每日广告积分上限：控制成本与防刷，与云函数 credits 中的上限保持一致
export const DAILY_AD_LIMIT = 5;
