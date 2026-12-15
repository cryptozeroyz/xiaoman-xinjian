// 霞鹜文楷加载器。
// FONT_URLS.kai 支持两种形式：
// - https:// 直链（云存储公开读时可用）
// - cloud:// 文件 ID（存储私有时，先换取临时地址再加载；免费体验版环境就是这种情况）
// 字体加载是全局的，加载过一次后直接回调，不重复请求。
import { FONT_URLS } from '../config/env';

let loaded = false;

export function loadKaiFont(onReady: (fontFamily: string) => void) {
  const src = FONT_URLS.kai;
  if (!src) return;
  if (loaded) {
    onReady('LXGW, serif');
    return;
  }
  const doLoad = (url: string) => {
    wx.loadFontFace({
      family: 'LXGW',
      source: `url("${url}")`,
      scopes: ['native'], // canvas 绘制需要 native 作用域
      success: () => {
        loaded = true;
        onReady('LXGW, serif');
      },
      fail: (e: any) => console.warn('字体加载失败，使用系统衬线体', e),
    });
  };
  if (src.indexOf('cloud://') === 0) {
    wx.cloud.getTempFileURL({
      fileList: [src],
      success: (res: any) => {
        const f = res.fileList && res.fileList[0];
        if (f && f.status === 0 && f.tempFileURL) {
          doLoad(f.tempFileURL);
        } else {
          console.warn('获取字体临时地址失败', f);
        }
      },
      fail: (e: any) => console.warn('获取字体临时地址失败', e),
    });
  } else {
    doLoad(src);
  }
}
