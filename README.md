# team-pulse · 团队进展同频

> 一个部门、一个团队、甚至为一个方案临时组建的小群，都能用它做到「每天一句，进度可见」。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## 这是什么

`team-pulse` 是一套**可定制的团队进展同步方案**，同时是一个 WorkBuddy Skill（`team-pulse-builder`）。

- 打开链接就能填，不用注册账号；可加到手机 / 电脑桌面当 PWA 用。
- 两类内容：**今日其他工作**（当天清）和 **持续项目**（跨天挂到底，每天写一句进展）。
- 应用内有待办提醒；群里可接 **企业微信 / 飞书 / 钉钉** 官方机器人做下班提醒。
- 团队名、成员、主题色、场景预设、提醒节奏全部配置化，模板里没有任何公司专属信息。

## 快速开始

```bash
# 1. 复制示例配置并填写
cp config.example.json team.config.json

# 2. 构建
python scripts/init_workspace.py --config team.config.json --out dist

# 3. 把 dist/ 发布为静态站点，得到域名和分享码

# 4. 回填 workspace.endpoint / shareCode / appUrl，重新构建并发布
```

构建产物 `dist/` 是纯静态文件，可部署到任意静态托管。数据与鉴权走 WorkBuddy 云数据库，建表字段见 [`references/cloud-setup.md`](references/cloud-setup.md)。

## 三种场景预设

| 预设 | 适用 | 特点 |
| --- | --- | --- |
| `department` 部门日常版 | 成员固定的部门日报 / 周报 | 全模块开启，工作日 17:00 提醒 |
| `project` 项目攻坚版 | 有起止日期的项目组 | 强调到期预警与进展留痕，17:30 提醒 |
| `taskforce` 专项小组版 | 为某个方案临时组建的小群 | 关闭 AI 助手，18:00 提醒，不限工作日 |

详见 [`references/presets.md`](references/presets.md)。

## 目录结构

```
.
├── SKILL.md                    # WorkBuddy Skill 入口：搭建师工作流
├── config.example.json         # 配置模板（全占位值，无真实信息）
├── app/                        # 通用应用模板（零品牌硬编码）
├── scripts/
│   ├── init_workspace.py       # 配置 → 可部署产物
│   └── notify.py               # 群机器人提醒（企微 / 飞书 / 钉钉）
├── templates/presets/          # 三种场景预设
├── references/                 # 建表、机器人接入、方案设计与商业化说明
└── docs/DESIGN.md              # 定制设计方案
```

## 作为 Skill 使用

把整个仓库目录作为 Skill 安装到 WorkBuddy，或直接复制 `SKILL.md` + 子目录到 `~/.workbuddy/skills/team-pulse-builder/`。之后对用户说「帮我做一个团队进展同步工具」即可触发搭建流程。

Skill 会引导问清：团队名、场景、成员、主题色、提醒渠道与时间；然后自动完成配置、构建、部署与安全检查。

## 群提醒

```bash
python scripts/notify.py --config dist/notify.config.json --mode preview
python scripts/notify.py --config dist/notify.config.json --mode send
```

只调用使用者自己配置的官方机器人 Webhook，**不模拟点击任何桌面客户端**。微信个人群没有官方机器人接口，本项目明确不支持，理由见 [`references/bot-webhooks.md`](references/bot-webhooks.md)。

## 隐私与安全

- 仓库内没有任何真实姓名、手机号、群名、Webhook、二维码或填报数据。
- `publishableKey` 与 `shareCode` 属于公开可用的前端配置，不是管理员密钥。
- 团队成员的填报数据归团队所有；本项目不持有任何团队数据。
- 群机器人手机号只用于 @ 提醒，不落盘到运营方服务器。

## 收费与开源边界

核心代码与 Skill **永久 MIT 开源**。运营方提供的托管、私有化部署、场景定制与 AI 增值属于可选付费服务，不影响开源版本的完整性。商业化调研与建议见 [`references/monetization.md`](references/monetization.md)。

## License

[MIT](LICENSE)
