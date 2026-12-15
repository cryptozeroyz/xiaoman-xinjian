// 心情趋势图：最近 7 天的折线图（canvas type="2d" 绘制，无第三方依赖）。
// 某天没打卡则该天无点（断开的真实，比补假的温柔）。
const W = 690;
const H = 320;
const PAD_X = 50;
const PAD_TOP = 30;
const PAD_BOTTOM = 60;
const DAYS = 7;

Component({
  properties: {
    // points: [{ dateStr 'YYYY-MM-DD', mood, value 1-5 }]
    points: { type: Array, value: [] },
  },

  observers: {
    points: function () {
      if ((this as any)._ready) this.draw();
    },
  },

  lifetimes: {
    ready() {
      // type="2d" 画布：取节点、设定内部分辨率、拿 2d 上下文
      this.createSelectorQuery()
        .select('#moodChart')
        .fields({ node: true, size: true })
        .exec((res: any) => {
          const canvas = res[0].node;
          canvas.width = W;
          canvas.height = H;
          (this as any)._canvas = canvas;
          (this as any)._ctx = canvas.getContext('2d');
          (this as any)._ready = true;
          this.draw();
        });
    },
  },

  methods: {
    // 生成最近 7 天的日期序列（含没打卡的日子）
    daySeries(): { dateStr: string; label: string }[] {
      const out = [];
      for (let i = DAYS - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 24 * 3600 * 1000);
        const mm = d.getMonth() + 1;
        const dd = d.getDate();
        const y = d.getFullYear();
        const dateStr = `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        out.push({ dateStr, label: i === 0 ? '今天' : `${mm}/${dd}` });
      }
      return out;
    },

    draw() {
      const ctx = (this as any)._ctx as any;
      if (!ctx) return;
      // 清空（重绘时避免叠影）
      ctx.clearRect(0, 0, W, H);
      const days = this.daySeries();
      const colW = (W - PAD_X * 2) / (DAYS - 1);
      const plotH = H - PAD_TOP - PAD_BOTTOM;

      // 纵向位置：value 1-5 → y 坐标
      const yOf = (v: number) => PAD_TOP + plotH - ((v - 1) / 4) * plotH;
      const xOf = (i: number) => PAD_X + i * colW;

      // 背景网格线（5 档）
      ctx.strokeStyle = '#EFE8DB';
      ctx.lineWidth = 1;
      for (let v = 1; v <= 5; v++) {
        ctx.beginPath();
        ctx.moveTo(PAD_X, yOf(v));
        ctx.lineTo(W - PAD_X, yOf(v));
        ctx.stroke();
      }

      // 把打卡记录映射到 7 天序列
      const map: Record<string, any> = {};
      (this.data.points as any[]).forEach((p) => { map[p.dateStr] = p; });

      // 折线：只连接相邻都有记录的点
      ctx.strokeStyle = '#8FA392';
      ctx.lineWidth = 3;
      for (let i = 0; i < DAYS - 1; i++) {
        const a = map[days[i].dateStr];
        const b = map[days[i + 1].dateStr];
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(xOf(i), yOf(a.value));
          ctx.lineTo(xOf(i + 1), yOf(b.value));
          ctx.stroke();
        }
      }

      // 数据点 + 心情名
      days.forEach((day, i) => {
        const p = map[day.dateStr];
        if (p) {
          ctx.fillStyle = '#6B7F76';
          ctx.beginPath();
          ctx.arc(xOf(i), yOf(p.value), 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '20px sans-serif';
          ctx.fillStyle = '#6E675E';
          ctx.textAlign = 'center';
          ctx.fillText(p.mood, xOf(i), yOf(p.value) - 16);
        }
        // 日期标签
        ctx.font = '20px sans-serif';
        ctx.fillStyle = '#9A938A';
        ctx.textAlign = 'center';
        ctx.fillText(day.label, xOf(i), H - 24);
      });
    },
  },
});
