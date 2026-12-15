// 小程序码生成云函数（发布后手动运行一次即可）。
// 前提：小程序必须已发布正式版（微信限制：未发布的小程序无法生成小程序码）。
// 运行方式：云开发控制台 → 云函数 qrcode → 云端测试 → 直接运行。
// 成功后返回云存储地址，把地址填入 miniprogram/config/env.ts 的 QR_CODE_URL。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async () => {
  // getUnlimited：数量无限制的小程序码，scene 可用于渠道标记
  const res = await cloud.openapi.wxacode.getUnlimited({
    scene: 'brand',
    page: 'pages/home/home',
    width: 280,
    checkPath: false, // 正式版发布后改为 true 更严谨；false 兼容体验版调试
  });

  if (!res || !res.buffer) {
    return { code: 500, message: '生成失败：请确认小程序已发布', detail: res };
  }

  // 存入云存储（覆盖同名文件，地址保持稳定）
  const uploaded = await cloud.uploadFile({
    cloudPath: 'brand/mpcode.png',
    fileContent: res.buffer,
  });

  // 换取可访问的下载地址（有效期以接口返回为准；如过期可重新运行本函数）
  const urlRes = await cloud.getTempFileURL({ fileList: [uploaded.fileID] });
  const url = urlRes.fileList[0] && urlRes.fileList[0].tempFileURL;

  return {
    code: 0,
    data: {
      fileID: uploaded.fileID,
      url,
      tip: '把 url 填入 miniprogram/config/env.ts 的 QR_CODE_URL',
    },
  };
};
