---
name: team-pulse-builder
display_name: 团队进展同频搭建师
display_name_en: Team Pulse Builder
description: "团队进展同频搭建师。当用户说「做一个团队进展同步工具 / 工作日报系统 / 部门周报看板 / 项目进展群 / 给临时项目组做个填报页」，或希望用企业微信、飞书、钉钉做进展收集与下班提醒时使用。本技能引导 Agent 问清团队信息与场景，从零生成一个可部署、可换肤、可接群机器人的静态协作应用；适合部门、固定团队和临时专项小组。"
description_zh: "一句话搭一个团队进展同步页：部门、固定团队或临时项目组每天填一句进展，持续项目逐日留痕，到点用企业微信 / 飞书 / 钉钉群机器人提醒。"
description_en: "Build a lightweight team progress sync app in one go — daily one-line updates, ongoing project progress, and scheduled reminders via WeCom, Feishu or DingTalk group bots."
version: 1.0.0
author: "binggao2027"
examples_zh:
  - "帮我们部门搭一个每天填一句进展的团队进度页"
  - "用企业微信群机器人每天 17:00 提醒大家填工作日报"
  - "做一个持续项目进展看板，到期前提醒我"
examples_en:
  - "Build a daily progress page for our team to submit one-line updates"
  - "Set up a WeCom group bot to remind everyone to fill in the work log at 17:00"
  - "Create an ongoing project tracker with due-date reminders"
agent_created: true
---

# 团队进展同频搭建师（team-pulse-builder）

## 定位

把「一句话同步进展」这件小事，做成一个属于这个团队自己的轻量应用。

- **不是一个通用软件**，而是一套可定制的搭建方案：团队名、成员、场景、主题色、提醒渠道都由使用者决定。
- **面向办公场景**：一个部门、一个固定团队、甚至为一个方案临时组建的小群。
- **入口是链接，不是安装**：打开即用，不用注册；PWA 可加到手机 / 电脑桌面。
- **提醒走官方机器人**：企业微信群机器人 / 飞书自定义机器人 / 钉钉自定义机器人。**不模拟点击微信客户端**。
- **先给对方看效果**：对外介绍时先发预览链接，再谈定制。预览：https://team-pulse-preview.app.workbuddy.host/?sharecode=JAUXYZIHWZ

## 何时使用

- 用户想搭一个「大家每天填一句进展」的页面或看板。
- 用户想跟踪持续项目的推进、到期预警、历史进展留痕。
- 用户想在企业微信 / 飞书 / 钉钉群里定时提醒成员填写。
- 用户想把现有「工作日记」类产品改造成别的团队 / 别的品牌使用。

## 核心概念（先跟用户对齐）

1. **今日其他工作**：当天记、当天清，一件一行。
2. **持续项目**：跨天推进的事项才建，带开始日期与预计结束日期，每天在下面写一句进展；历史进展折叠保留。
3. **待办提醒**：应用内面板按「我 / 我的项目 / 今天没更新」三类提示；群机器人按配置时间统一发一次。
4. **成员即姓名**：不设账号密码，首次进入选择自己的名字；适合 3–50 人的小团队。

## 工作流程

### 第 1 步：收集信息（一次问完，不要挤牙膏）

向用户确认下列内容。用户说不清的，用括号里的默认值，不要卡住流程：

| 项目 | 说明 | 默认值 |
| --- | --- | --- |
| 团队 / 产品名 | 会显示在标题、分享图、群消息里 | 必填 |
| 场景 | `department` 部门日常 / `project` 项目攻坚 / `taskforce` 专项小组 | 让用户三选一，不答则 `department` |
| 成员名单 | 姓名即可，可带角色；用于选择身份与 @ 提醒 | 必填 |
| 主题色 | 十六进制色值 | `#FF7A15` |
| 提醒渠道 | `wecom` / `feishu` / `dingtalk` / `none` | `none` |
| 提醒时间 | 24 小时制，如 `17:00` | `17:00` |
| 是否只工作日提醒 | 是 / 否 | 是 |

视觉默认「深海青 + 琥珀」：青蓝承担主界面，琥珀只用于「今日进展」高亮。用户没有明确品牌色时不要改成满屏暖色，那会破坏视觉锚点。

明确告诉用户：群机器人 Webhook 属于敏感信息，**不要写进公开仓库**，只在本地配置里填。

### 第 2 步：生成配置

以 `templates/config.example.json` 为底稿（GitHub 仓库里在根目录同名文件），复制成工作区里的 `team.config.json`，填入第 1 步的信息。

- `brand`：团队名、简称、应用名、标语、主题色。
- `workspace`：部署后得到的域名、`publishableKey`、`shareCode`、完整访问地址。
- `members`：成员数组。
- `preset`：场景预设，见 `templates/` 下的 `presets-*.json`（GitHub 仓库为 `templates/presets/*.json`）。
- `modules`：模块开关，预设已给出合理默认值，可覆盖。
- `reminder`：渠道、时间、Webhook、姓名到手机号的映射（仅企微 / 钉钉 @ 用）。

若用户还没有部署地址：先用占位地址构建一次，部署完成后把真实地址回填，再构建一次。

### 第 3 步：构建

```bash
python scripts/init_workspace.py --config team.config.json --out dist
```

构建器会：套用场景预设 → 校验必填项 → 渲染模板 → 写入 `config.js` → 换肤 → 准备 SDK 与入口二维码 → 产出 `dist/`。

校验要求：`node --check dist/app.js` 必须通过，`dist/` 中不能有 `{{` 占位符残留。

### 第 4 步：部署

优先用 WorkBuddy 内置的「发布为应用」能力，把 `dist/` 作为静态站点发布，得到访问链接。若用户已有托管环境，也可以直接上传 `dist/`。

发布后必须把三件事回填并重新构建：
1. `workspace.endpoint`（托管域名）
2. `workspace.shareCode`（分享码）
3. `workspace.appUrl`（完整链接）

再确认云数据库里有这 7 张表：`progress_people`、`progress_entries`、`progress_projects`、`progress_project_updates`、`progress_daily_items`、`progress_comments`、`progress_likes`。首次使用需要写一张 `progress_people` 记录作为成员档案（姓名即 `author_key`）。

### 第 5 步：群提醒（可选）

1. 在对应办公软件里建群机器人，复制 Webhook 到 `reminder.webhook`。
2. 企微 / 钉钉如果需要 @ 到具体人，在 `nameToMobile` 填「姓名 → 该平台绑定手机号」；飞书自定义机器人按姓名文本提醒。
3. 用预览确认消息内容：
   ```bash
   python scripts/notify.py --config dist/notify.config.json --mode preview
   ```
4. 确认无误后再真正发送：把 `--mode` 改成 `send`，并用系统定时任务在工作日指定时间执行。
5. 第一次务必先发到测试群，不要直接对正式群发。

## 三条硬规则

1. **不碰个人隐私**：不在仓库里放真实姓名、手机号、群名、Webhook、二维码。示例配置一律用「张三 / 李四」等占位名。
2. **不模拟客户端**：不写任何模拟鼠标键盘操作微信 / 企业微信 / 飞书 / 钉钉桌面的脚本。只用官方机器人 Webhook。微信个人群没有官方机器人接口，如用户坚持，明确说明做不到并给出替代方案（把链接发到群里 + 群公告）。
3. **不承诺自动过审**：Skill 市场提交zip 包后有审核流程，描述与权限声明按平台要求写；不要替用户保证结果。

## 交付清单

完成一次搭建后，向用户交付：

- [ ] 可访问的应用链接
- [ ] `team.config.json`（用户自己保留，含真实配置）
- [ ] 一张可直接发群的入口图 / 日报图
- [ ] 群机器人提醒配置说明与预览截图
- [ ] 成员使用说明：怎么选身份、怎么填、怎么看项目进展

## 参考文件

- `references/presets.md` —— 三种场景预设的选用建议与字段差异
- `references/cloud-setup.md` —— 云数据库建表与鉴权说明
- `references/bot-webhooks.md` —— 企微 / 飞书 / 钉钉机器人接入对照
- `references/monetization.md` —— 收费增值服务方案（运营方参考，不面向最终用户展示）
