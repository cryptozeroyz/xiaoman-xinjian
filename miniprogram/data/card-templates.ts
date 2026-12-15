// 卡片模板表：页面（模板切换条）与 card-canvas 组件（绘制）共用这一份，
// 保证「切换条看到的」和「画布画出来的」永远一致。
export interface CardTemplateDef {
  id: number;
  name: string;
  bg: string;
  ink: string;
  accent: string;
  fontSize: number;
  align: 'left' | 'center';
  deco: 'lines' | 'date' | 'frame' | 'night' | 'ruled' | 'quote';
}

export const CARD_TEMPLATES: CardTemplateDef[] = [
  { id: 1, name: '米白', bg: '#FAF6EF', ink: '#4A453E', accent: '#C9A87C', fontSize: 46, align: 'center', deco: 'lines' },
  { id: 2, name: '雾蓝', bg: '#DCE6EA', ink: '#3E4A55', accent: '#7A9BA8', fontSize: 44, align: 'left', deco: 'date' },
  { id: 3, name: '灰绿', bg: '#E6EBE3', ink: '#44503F', accent: '#8FA392', fontSize: 46, align: 'center', deco: 'frame' },
  { id: 4, name: '夜色', bg: '#2E3440', ink: '#E9E4DA', accent: '#C9A87C', fontSize: 46, align: 'center', deco: 'night' },
  { id: 5, name: '信笺', bg: '#FBF8F1', ink: '#5A5148', accent: '#B7A284', fontSize: 44, align: 'left', deco: 'ruled' },
  { id: 6, name: '短句', bg: '#F3E8DC', ink: '#4A3F35', accent: '#B0764F', fontSize: 58, align: 'center', deco: 'quote' },
];
