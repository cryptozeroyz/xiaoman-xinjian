// 心情标签选择器：7 个预设心情，默认最多选 2 个（日记页传 max=1 单选）。
// 注意：WXML 绑定表达式不支持函数调用（如 indexOf），
// 所以「是否选中」必须在 JS 里算好，以 chips[].on 的形式喂给视图。
const MOODS = ['疲惫', '焦虑', '想念', '委屈', '开心', '迷茫', '平静'];

Component({
  // apply-shared：让页面级 CSS 变量（配色 tokens）能继承进组件内部
  options: { styleIsolation: 'apply-shared' },
  properties: {
    max: { type: Number, value: 2 },
    // 外部预填的选中项（如从卡片页带心情进日记）
    value: { type: Array, value: [] },
  },
  observers: {
    value: function (v: string[]) {
      this.applySelected(Array.isArray(v) ? v : []);
    },
  },
  data: {
    selected: [] as string[],
    chips: MOODS.map((name) => ({ name, on: false })),
  },
  methods: {
    // 同步选中状态到视图（selected 是给逻辑的，chips 是给渲染的）
    applySelected(selected: string[]) {
      this.setData({
        selected,
        chips: MOODS.map((name) => ({ name, on: selected.indexOf(name) >= 0 })),
      });
    },

    onTap(e: any) {
      const mood = e.currentTarget.dataset.mood as string;
      const selected = this.data.selected.slice();
      const idx = selected.indexOf(mood);
      if (idx >= 0) {
        selected.splice(idx, 1); // 再点一次取消
      } else {
        if (selected.length >= this.data.max) selected.shift(); // 满了就挤掉最早选的
        selected.push(mood);
      }
      this.applySelected(selected);
      this.triggerEvent('change', { selected });
    },
  },
});
