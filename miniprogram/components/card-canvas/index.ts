// 卡片绘制组件：用 canvas（type="2d"）把治愈文案画成一张 1080×1440 的图片。
// - 预览：内部缓冲 1080×1440，CSS 缩放到 690×920 rpx 显示，所见即所得。
// - 导出：wx.canvasToTempFilePath 直接输出全分辨率，无需二次绘制。
// - 6 套模板只改「配色 + 字体大小 + 对齐 + 装饰元素」，逻辑共用。
// - 水印与小程序码占位：免费版必带（Plus 会员去水印）。

// 内部分辨率（3:4，朋友圈 1080×1440 与小红书 1242×1660 比例几乎一致，
// 经对比两平台都接受 3:4 竖图，故统一输出 1080×1440，避免维护两套画布）
const W = 1080;
const H = 1440;
const PADDING = 110; // 正文左右留白

// 模板表与页面共用（data/card-templates.ts），不再由本组件反向提供给页面
import { CARD_TEMPLATES as TEMPLATES, CardTemplateDef } from '../../data/card-templates';

type TemplateDef = CardTemplateDef;

Component({
  properties: {
    text: { type: String, value: '' },
    templateId: { type: Number, value: 1 },
    watermark: { type: Boolean, value: true }, // 免费版必带水印
    fontFamily: { type: String, value: 'serif' }, // 页面加载好开源字体后传入
    qrUrl: { type: String, value: '' }, // 正式小程序码图片地址（来自 config/env.ts，空则画占位框）
  },

  observers: {
    'text, templateId, watermark, fontFamily': function () {
      // 属性变化时重绘（画布初始化完成之后才允许画）
      if ((this as any)._ready) this.draw();
    },
    qrUrl: function (url: string) {
      if (url && (this as any)._ready) this.loadQr(url);
    },
  },

  lifetimes: {
    ready() {
      // type="2d" 画布：先取节点、设定内部分辨率，拿到 2d 上下文
      this.createSelectorQuery()
        .select('#cardCanvas')
        .fields({ node: true, size: true })
        .exec((res: any) => {
          const canvas = res[0].node;
          canvas.width = W;
          canvas.height = H;
          (this as any)._canvas = canvas;
          (this as any)._ctx = canvas.getContext('2d');
          (this as any)._ready = true;
          if (this.data.qrUrl) {
            this.loadQr(this.data.qrUrl);
          } else {
            this.draw();
          }
        });
    },
  },

  methods: {
    // 预加载小程序码图片：2d canvas 的 drawImage 需要 Image 对象
    loadQr(url: string) {
      const img = (this as any)._canvas.createImage();
      img.onload = () => {
        (this as any)._qrImg = img;
        this.draw();
      };
      img.onerror = () => {
        // 加载失败退回占位框，不影响卡片主体
        (this as any)._qrImg = null;
        this.draw();
      };
      img.src = url;
    },

    draw() {
      const ctx = (this as any)._ctx as any;
      if (!ctx) return;
      const { text, templateId, watermark, fontFamily } = this.data;
      const tpl = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];

      // 1. 背景
      ctx.fillStyle = tpl.bg;
      ctx.fillRect(0, 0, W, H);

      // 2. 模板装饰
      this.drawDeco(ctx, tpl);

      // 3. 正文（自动换行 + 垂直居中）
      const lines = this.wrapText(ctx, text, tpl);
      const lineHeight = tpl.fontSize * 1.9;
      const blockH = lines.length * lineHeight;
      let y = (H - blockH) / 2 + tpl.fontSize; // 首行基线
      ctx.fillStyle = tpl.ink;
      ctx.font = `${tpl.fontSize}px ${fontFamily}`;
      ctx.textAlign = tpl.align;
      const x = tpl.align === 'center' ? W / 2 : PADDING;
      lines.forEach((line) => {
        ctx.fillText(line, x, y);
        y += lineHeight;
      });

      // 4. 水印 + 小程序码占位（免费版必带）
      if (watermark) this.drawWatermark(ctx, tpl);
    },

    // 按模板绘制装饰元素
    drawDeco(ctx: any, tpl: TemplateDef) {
      ctx.strokeStyle = tpl.accent;
      ctx.fillStyle = tpl.accent;
      if (tpl.deco === 'lines') {
        // 顶部与底部各一条细线，中间小圆点
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(W / 2 - 80, 130); ctx.lineTo(W / 2 + 80, 130); ctx.stroke();
        ctx.beginPath(); ctx.arc(W / 2, H - 330, 6, 0, Math.PI * 2); ctx.fill();
      } else if (tpl.deco === 'date') {
        // 左上角日期 + 正文左侧竖条
        const d = new Date();
        ctx.font = '28px serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`, PADDING, 180);
        ctx.fillRect(PADDING - 28, (H - 220) / 2, 6, 220);
      } else if (tpl.deco === 'frame') {
        // 双线边框
        ctx.lineWidth = 2;
        ctx.strokeRect(56, 56, W - 112, H - 112);
        ctx.strokeRect(72, 72, W - 144, H - 144);
      } else if (tpl.deco === 'night') {
        // 右上角一枚小月亮
        ctx.beginPath(); ctx.arc(W - 180, 190, 34, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = tpl.bg;
        ctx.beginPath(); ctx.arc(W - 165, 178, 30, 0, Math.PI * 2); ctx.fill();
      } else if (tpl.deco === 'ruled') {
        // 信纸横线
        ctx.strokeStyle = '#E8DFCE';
        ctx.lineWidth = 1;
        for (let ly = 260; ly < H - 260; ly += 96) {
          ctx.beginPath(); ctx.moveTo(PADDING, ly); ctx.lineTo(W - PADDING, ly); ctx.stroke();
        }
      } else if (tpl.deco === 'quote') {
        // 左上角大引号
        ctx.font = '160px serif';
        ctx.textAlign = 'left';
        ctx.fillText('“', PADDING - 20, 300);
      }
    },

    // 自动换行：按字符测宽，超过行宽就换行
    wrapText(ctx: any, text: string, tpl: TemplateDef): string[] {
      ctx.font = `${tpl.fontSize}px ${this.data.fontFamily}`;
      const maxW = W - PADDING * 2 - (tpl.deco === 'frame' ? 80 : 0);
      const lines: string[] = [];
      let line = '';
      for (const ch of String(text || '')) {
        const trial = line + ch;
        if (ctx.measureText(trial).width > maxW && line) {
          lines.push(line);
          line = ch;
        } else {
          line = trial;
        }
      }
      if (line) lines.push(line);
      return lines.slice(0, 8); // 兜底：最多 8 行，防止超长文案溢出
    },

    // 底部品牌水印 + 小程序码（已配置正式码则绘制真码，否则占位框）
    drawWatermark(ctx: any, tpl: TemplateDef) {
      const isDark = tpl.deco === 'night';
      const dim = isDark ? 'rgba(233,228,218,0.55)' : 'rgba(74,69,62,0.45)';
      const size = 110;
      const qx = W / 2 - size / 2;
      const qy = H - 240;
      const qrImg = (this as any)._qrImg;
      if (qrImg) {
        // 正式小程序码：白底衬托，任何模板配色下都可扫
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(qx - 8, qy - 8, size + 16, size + 16);
        ctx.drawImage(qrImg, qx, qy, size, size);
      } else {
        // 占位：细线方框 + 内部十字纹
        ctx.strokeStyle = dim;
        ctx.lineWidth = 2;
        ctx.strokeRect(qx, qy, size, size);
        ctx.beginPath();
        ctx.moveTo(qx + size / 3, qy); ctx.lineTo(qx + size / 3, qy + size);
        ctx.moveTo((qx + (size / 3) * 2), qy); ctx.lineTo(qx + (size / 3) * 2, qy + size);
        ctx.moveTo(qx, qy + size / 3); ctx.lineTo(qx + size, qy + size / 3);
        ctx.moveTo(qx, qy + (size / 3) * 2); ctx.lineTo(qx + size, qy + (size / 3) * 2);
        ctx.stroke();
      }
      // 品牌小字
      ctx.fillStyle = dim;
      ctx.font = '24px serif';
      ctx.textAlign = 'center';
      ctx.fillText('小满信笺 · 心事有处寄，生活有小满', W / 2, H - 90);
    },

    // 导出当前画布为临时图片路径（全分辨率 PNG）
    exportImage(): Promise<string> {
      return new Promise((resolve, reject) => {
        wx.canvasToTempFilePath(
          {
            canvas: (this as any)._canvas,
            x: 0,
            y: 0,
            width: W,
            height: H,
            destWidth: W,
            destHeight: H,
            fileType: 'png',
            success: (res: any) => resolve(res.tempFilePath),
            fail: reject,
          } as any,
          this
        );
      });
    },
  },
});
