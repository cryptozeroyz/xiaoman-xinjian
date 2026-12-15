// 写信场景的客户端元数据（问题文案、语气选项）。
// 注意：骨架模板在服务端 cloudfunctions/letter/letter-templates.json，
// 两边的场景 id 必须一一对应（新增场景时两处都要加）。
export interface LetterQuestion {
  key: 'name' | 'detail' | 'heart';
  title: string;
  placeholder: string;
}

export interface LetterScene {
  id: string;
  label: string;
  desc: string;
  questions: LetterQuestion[];
  tones: string[]; // 该场景可选的语气（纪念逝者场景不提供「幽默」）
}

const ALL_TONES = ['温柔', '朴实', '幽默', '郑重'];

export const LETTER_SCENES: LetterScene[] = [
  {
    id: 'thanks-parents',
    label: '感谢父母',
    desc: '那些当面说不出口的谢谢',
    questions: [
      { key: 'name', title: '想对谁说？', placeholder: '比如：爸妈、老妈、爸' },
      { key: 'detail', title: '你们之间一件具体的小事', placeholder: '比如：高三那年，妈每天五点起来给我熬粥' },
      { key: 'heart', title: '你最想让他们知道什么？', placeholder: '比如：我在外面其实过得挺好，不用总惦记我' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'apology-partner',
    label: '向伴侣道歉',
    desc: '对不起，这次好好说',
    questions: [
      { key: 'name', title: '想对谁说？', placeholder: '比如：老婆、老周、宝' },
      { key: 'detail', title: '那次争执或你做得不对的事', placeholder: '比如：上周我忘了我们的纪念日，还嫌你小题大做' },
      { key: 'heart', title: '你最想让 TA 知道什么？', placeholder: '比如：我气的是没把话说好的自己，不是你' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'confession',
    label: '告白',
    desc: '把藏了很久的话，交给纸笔',
    questions: [
      { key: 'name', title: '想对谁说？', placeholder: '比如：小林、阿哲' },
      { key: 'detail', title: '让你心动的那件小事', placeholder: '比如：去年下雨，你把伞偏向我这边，自己湿了半边' },
      { key: 'heart', title: '你最想让 TA 知道什么？', placeholder: '比如：我喜欢你，认真且持续的那种' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'comfort-friend',
    label: '安慰朋友',
    desc: '不会说话的时候，写信也可以',
    questions: [
      { key: 'name', title: '想安慰谁？', placeholder: '比如：老王、闺蜜佳佳' },
      { key: 'detail', title: 'TA 正在经历的事', placeholder: '比如：她最近被裁员了，还要装作没事' },
      { key: 'heart', title: '你最想让 TA 知道什么？', placeholder: '比如：你不是一个人，我一直在' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'memorial',
    label: '纪念逝去的人或宠物',
    desc: '思念有处安放',
    questions: [
      { key: 'name', title: '想对谁说？（名字或称呼）', placeholder: '比如：爷爷、豆豆（我的猫）' },
      { key: 'detail', title: '一件你们之间的小事', placeholder: '比如：每天放学，它都蹲在门口等我' },
      { key: 'heart', title: '你最想让 TA 知道什么？', placeholder: '比如：谢谢你陪过我，我没有忘记' },
    ],
    tones: ['温柔', '朴实', '郑重'], // 纪念场景不提供「幽默」，保持格外温和
  },
  {
    id: 'past-self',
    label: '写给过去的自己',
    desc: '抱抱那个时候的你',
    questions: [
      { key: 'name', title: '想对哪个时候的你说？', placeholder: '比如：十八岁的我、刚失恋的我' },
      { key: 'detail', title: '那个时候你正在经历的事', placeholder: '比如：复读那年冬天，觉得自己哪儿都不够好' },
      { key: 'heart', title: '你最想告诉那个时候的自己什么？', placeholder: '比如：你比自己以为的结实多了' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'future-self',
    label: '写给未来的自己',
    desc: '寄一封慢递，给将来的你',
    questions: [
      { key: 'name', title: '想对多久之后的你说？', placeholder: '比如：三年后的我、四十岁的我' },
      { key: 'detail', title: '此刻你正在经历的事', placeholder: '比如：刚来这座城市，一切从头开始' },
      { key: 'heart', title: '你最想拜托未来的自己什么？', placeholder: '比如：别忘了现在这股劲儿' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'farewell',
    label: '告别',
    desc: '好好说再见',
    questions: [
      { key: 'name', title: '想和谁告别？', placeholder: '比如：老同事、这座城市、前任' },
      { key: 'detail', title: '一段你们共同的经历', placeholder: '比如：一起熬过的那些项目，楼下的夜宵摊' },
      { key: 'heart', title: '告别前最想说什么？', placeholder: '比如：谢谢你，我不遗憾' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'reconciliation',
    label: '和解',
    desc: '把放了很久的事，轻轻放下',
    questions: [
      { key: 'name', title: '想与谁和解？', placeholder: '比如：多年没联系的父亲、闹掰的朋友' },
      { key: 'detail', title: '横在你们之间的那件事', placeholder: '比如：那年争吵之后，我们五年没说过话' },
      { key: 'heart', title: '你最想让对方知道什么？', placeholder: '比如：我不怪你了，也不想再耗下去了' },
    ],
    tones: ALL_TONES,
  },
  {
    id: 'custom',
    label: '自定义',
    desc: '任何你想说的话',
    questions: [
      { key: 'name', title: '想对谁说？', placeholder: '一个称呼，或一个名字' },
      { key: 'detail', title: '一件与之相关的具体小事', placeholder: '越具体，信越像你写的' },
      { key: 'heart', title: '你最想让 TA 知道什么？', placeholder: '写信的核心，就这一句' },
    ],
    tones: ALL_TONES,
  },
];
