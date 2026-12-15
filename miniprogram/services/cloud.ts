// 云函数统一调用封装：所有页面只通过这里访问后端。
// 约定：云函数返回 { code: 0, data: any } 表示成功；非 0 表示业务错误。
export function call<T = any>(name: string, data: Record<string, any> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success: (res: any) => {
        const result = res.result || {};
        if (result.code === 0) {
          resolve(result.data as T);
        } else {
          // 业务错误（如超出每日限额），message 由云函数给出
          const err: any = new Error(result.message || '服务开小差了，请稍后再试');
          err.code = result.code;
          reject(err);
        }
      },
      fail: (err: any) => {
        console.error(`云函数 ${name} 调用失败`, err);
        reject(new Error('网络不太好，请稍后再试'));
      },
    });
  });
}
