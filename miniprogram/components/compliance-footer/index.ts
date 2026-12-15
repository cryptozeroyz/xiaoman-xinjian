// 合规声明页脚：首页 / 我的 / 日记页（阶段三）底部固定展示，不可删除。
import { DISCLAIMER } from '../../config/wording';

Component({
  // apply-shared：让页面级 CSS 变量（配色 tokens）能继承进组件内部
  options: { styleIsolation: 'apply-shared' },
  externalClasses: ['ext-class'],
  data: {
    disclaimer: DISCLAIMER, // 文案统一来自 config/wording.ts，便于审核修改
  },
});
