// 极简全局类型声明：让 TypeScript 识别小程序 API。
// 说明：官方完整类型来自 npm 包 miniprogram-api-typings，
// 但为了给非技术维护者减负（免 npm install），这里只声明全局函数存在即可，
// 开发者工具的 TS 编译只做转译、不做类型阻塞，不影响运行。
declare const wx: any;
declare const App: any;
declare const Page: any;
declare const Component: any;
declare const getApp: any;
declare const getCurrentPages: any;
declare const require: any;
declare const module: any;
