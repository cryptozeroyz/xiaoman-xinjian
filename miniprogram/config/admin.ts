// 运营者 openid 白名单（客户端展示「运营看板」入口用）。
// 注意：真正的权限校验在 stats 云函数服务端，此处只是入口显隐；
// 两处名单需保持同步。openid 可在云开发控制台 users 集合中查到。
export const ADMIN_OPENIDS: string[] = ['YOUR_ADMIN_OPENID'];
