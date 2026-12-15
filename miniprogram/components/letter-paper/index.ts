// 信纸导出组件：把完整信件画成一张长图（宽 1080px，高度按文字量计算）。
// 与卡片不同：信纸内容长（300-600 字），所以画布定位在屏幕外、高度按内容动态设置，
// 只在用户点导出时才测量、绘制、出图。
const W = 1080;
const PADDING = 100;
const FONT_SIZE = 46;
const LINE_HEIGHT = 88;
const HEADER_H = 220; // 顶部：场景与日期
const FOOTER_H = 320; // 底部：水印与小程序码占位
const MAX_H = 3900; // 单张画布安全高度上限（超出说明文字过长，已在服务端截断）

Component({
  properties: {
    fontFamily: { type: String, value: 'serif' },
    qrUrl: { type: String, value: '' }, // 正式小程序码图片地址（空则画占位框）
  },

  lifetimes: {
    ready() {
      // type="2d" 画布：取节点并缓存（宽度固定，高度在导出时按内容设置）
      this.createSelectorQuery()
        .select('#letterCanvas')
        .fields({ node: true })
        .exec((res: any) => {
          const canvas = res[0].node;
          canvas.width = W;
          canvas.height = 1440; // 占位高度，导出时会重设
          (this as any)._canvas = canvas;
          (this as any)._ctx = canvas.getContext('2d');
        });
    },
  },

  methods: {
    // 对外主入口：传信的内容，返回临时图片路径
    // info: { name 称呼, sceneLabel 场景, content 正文, dateStr 日期 }
    exportLetter(info: any): Promise<string> {
      return new Promise(async (resolve, reject) => {
        const canvas = (this as any)._canvas;
        const ctx = (this as any)._ctx as any;
        if (!canvas || !ctx) {
          reject(new Error('画布尚未就绪'));
          return;
        }
        // 小程序码：2d canvas 的 drawImage 需要 Image 对象（只加载一次，之后复用）
        if (this.data.qrUrl && !(this as any)._qrImg && !(this as any)._qrFailed) {
          try {
            await new Promise((ok, no) => {
              const img = canvas.createImage();
              img.onload = () => {
                (this as any)._qrImg = img;
                ok(null);
              };
              img.onerror = no;
              img.src = this.data.qrUrl;
            });
          } catch (e) {
            (this as any)._qrFailed = true; // 失败一次后退回占位框，不再阻塞导出
          }
        }
        // 1. 测量：正文分行 + 计算总高（此时画布还是旧高度，但 measureText 只依赖字体设置）
        const lines = this.layout(ctx, String(info.content || ''));
        const height = Math.min(HEADER_H + lines.length * LINE_HEIGHT + FOOTER_H, MAX_H);
        // 2. 重设画布高度（会清空画布，随即重绘）
        canvas.height = height;
        this.draw(ctx, info, lines, height);
        // 3. 2d canvas 立即绘制，但保险起见下一帧再出图
        setTimeout(() => {
          wx.canvasToTempFilePath(
            {
              canvas,
              x: 0,
              y: 0,
              width: W,
              height,
              destWidth: W,
              destHeight: height,
              fileType: 'png',
              success: (res: any) => resolve(res.tempFilePath),
              fail: reject,
            } as any,
            this
          );
        }, 100);
      });
    },

    // 正文排版：按段落保留换行，段内自动换行
    layout(ctx: any, content: string): string[] {
      ctx.font = `${FONT_SIZE}px ${this.data.fontFamily}`;
      const maxW = W - PADDING * 2;
      const lines: string[] = [];
      content.split('\n').forEach((para) => {
        if (!para.trim()) {
          lines.push(''); // 段落空行
          return;
        }
        let line = '';
        for (const ch of para) {
          const trial = line + ch;
          if (ctx.measureText(trial).width > maxW && line) {
            lines.push(line);
            line = ch;
          } else {
            line = trial;
          }
        }
        if (line) lines.push(line);
      });
      return lines;
    },

    draw(ctx: any, info: any, lines: string[], height: number) {
      // 信纸底
      ctx.fillStyle = '#FBF8F1';
      ctx.fillRect(0, 0, W, height);
      // 淡淡横线（信纸质感）
      ctx.strokeStyle = '#EFE6D6';
      ctx.lineWidth = 1;
      for (let y = HEADER_H; y < height - FOOTER_H; y += LINE_HEIGHT) {
        ctx.beginPath();
        ctx.moveTo(PADDING, y);
        ctx.lineTo(W - PADDING, y);
        ctx.stroke();
      }
      // 顶部：场景 + 日期
      ctx.fillStyle = '#B7A284';
      ctx.font = '28px serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${info.sceneLabel} · ${info.dateStr}`, PADDING, 120);
      // 正文
      ctx.fillStyle = '#4A453E';
      ctx.font = `${FONT_SIZE}px ${this.data.fontFamily}`;
      let y = HEADER_H + FONT_SIZE;
      lines.forEach((line) => {
        if (line) ctx.fillText(line, PADDING, y);
        y += LINE_HEIGHT;
      });
      // 底部水印 + 小程序码（已配置正式码则绘制真码，否则占位框）
      const dim = 'rgba(74,69,62,0.45)';
      const size = 100;
      const qx = W / 2 - size / 2;
      const qy = height - 240;
      const qrImg = (this as any)._qrImg;
      if (qrImg) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(qx - 8, qy - 8, size + 16, size + 16);
        ctx.drawImage(qrImg, qx, qy, size, size);
      } else {
        ctx.strokeStyle = dim;
        ctx.lineWidth = 2;
        ctx.strokeRect(qx, qy, size, size);
        ctx.beginPath();
        ctx.moveTo(qx + size / 3, qy); ctx.lineTo(qx + size / 3, qy + size);
        ctx.moveTo(qx + (size / 3) * 2, qy); ctx.lineTo(qx + (size / 3) * 2, qy + size);
        ctx.moveTo(qx, qy + size / 3); ctx.lineTo(qx + size, qy + size / 3);
        ctx.moveTo(qx, qy + (size / 3) * 2); ctx.lineTo(qx + size, qy + (size / 3) * 2);
        ctx.stroke();
      }
      ctx.fillStyle = dim;
      ctx.font = '24px serif';
      ctx.textAlign = 'center';
      ctx.fillText('小满信笺 · 一封慢慢写的信', W / 2, height - 80);
    },
  },
});
