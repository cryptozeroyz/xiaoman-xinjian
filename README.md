# 小满信笺

心事有处寄，生活有小满。

小满信笺是一款微信小程序，提供心情卡片、心事日记、信件书写与分享、每周信、每日积分，以及个人数据导出与删除功能。

## 公开副本说明

本仓库是经过脱敏处理的公开副本，不包含用户数据、真实账号标识、云环境信息、部署密钥、备案与主体信息、本地开发配置、测试二维码、内部进度记录或危机关键词库。

支付、广告和会员功能默认关闭，相关实现保留。免费版每天首次打开自动赠送 10 积分，新用户另有 1 积分见面礼。

## 项目结构

- `miniprogram/`：小程序页面、组件、样式与前端服务。
- `cloudfunctions/`：登录、卡片、日记、信件、积分、内容安全、数据管理等云函数。
- `assets/`：字体等资源。
- `docs/`：通用上线材料。
- `cloudbaserc.json`：云函数部署配置。

## 使用前需要配置

请在自己的开发环境中补齐以下内容，不要把真实私密配置提交到公开仓库：

1. 在 `project.config.json` 中填写自己的小程序 AppID，并按本地情况创建 `project.private.config.json`。
2. 在 `miniprogram/config/env.ts` 中填写云环境 ID 和字体地址。
3. 在 `cloudbaserc.json` 中填写云环境 ID；如启用支付，再配置支付相关环境变量。
4. 在 `miniprogram/config/admin.ts` 与 `cloudfunctions/stats/index.js` 中填写运营者 openid。
5. 在 `miniprogram/config/legal.ts` 中填写自己的备案号和运营主体。
6. 分别配置 `miniprogram/data/crisis-keywords.ts` 与 `cloudfunctions/security/crisis-keywords.json` 中的危机关键词。公开副本仅保留占位内容，使用前必须换成自己的完整规则。
7. 按微信后台实际信息更新 `docs/上线材料.md` 中的占位内容。

## 开发与验收

使用微信开发者工具导入项目，完成上述配置后安装云函数依赖并部署。先在预览环境检查卡片、日记、信件、积分、内容安全和数据管理，再上传体验版。

请勿在公开仓库中提交 `.env`、真实密钥、用户数据、账号 openid、真实 AppSecret、后台二维码或本地隐私配置。
