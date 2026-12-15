// ============ AI 总开关与模型备案信息 ============
// AI_ENABLED = false：全部功能走内置文案库 / 模板拼装，产品完整可用。
// AI_ENABLED = true ：走 provider 接口调用云开发 AI 能力（混元）或其他已备案模型，
//                    调用失败会自动降级回模板版（阶段四实现）。
export const AI_ENABLED = false;

// 将来开启 AI 后，以下信息必须如实填写并展示在页面显著位置（合规要求）。
// 页面展示位置已预留在「我的」页底部（showModelInfo 为 true 时才渲染）。
export const AI_MODEL_INFO = {
  enabled: false,        // 开启 AI 后改为 true
  provider: '',          // 例如 '腾讯混元'
  modelName: '',         // 例如 'hunyuan-lite'
  recordNumber: '',      // 大模型备案号 / 上线编号，取得后填写
};

// provider 接口约定（阶段四实现，放在 services/ai/ 目录）：
//   generateCard(input): Promise<string>
//   generateLetter(input): Promise<string[]>
//   replyDiary(input): Promise<string>
//   generateWeekly(input): Promise<string>
// 所有实现必须捕获异常并抛出统一错误，由调用方降级到模板版。
