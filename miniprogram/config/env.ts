// ============ 部署前必须修改的配置 ============
// 云开发环境 ID：在微信开发者工具「云开发」控制台首页可看到，形如 xxx-1234567890
export const CLOUD_ENV_ID = 'YOUR_CLOUD_ENV_ID';

// 卡片字体（可商用开源字体，二选一或都用）：
// - 思源宋体 Source Han Serif（SIL OFL 协议，可商用）
// - 霞鹜文楷 LXGW WenKai（SIL OFL 协议，可商用）
// 用法：字体子集已上传到云存储 fonts/LXGWWenKai-subset.woff（2.0MB，
// 含通用规范汉字一二级 6500 字 + 产品全部语料，霞鹜文楷 SIL OFL 可商用）。
// 免费体验版环境的存储不允许公开读，所以这里填 cloud:// 文件 ID，
// 由 utils/font.ts 每次进入页面时换取临时地址再加载。
// 留空则自动回退到系统衬线体，不影响功能。
export const FONT_URLS = {
  kai: '',
  song: '',
};

// 正式小程序码图片地址（云存储下载链接）。
// 生成方法：小程序发布后，在云开发控制台对 qrcode 云函数做一次云端测试，
// 它会生成小程序码、存入云存储并返回下载地址，把地址填到这里。
// 留空时卡片/信纸底部绘制占位方框，不影响功能。
export const QR_CODE_URL = '';
