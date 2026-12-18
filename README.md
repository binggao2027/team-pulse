# 团队进展同频

> **群里问一句进度，翻两屏就找不到了。**
>
> 一个部门、一个团队、甚至为一个方案临时组建的小群，都能用一句话把进展写清楚、留得住、看得见。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## 🔗 在线预览（可直接点开体验）

**GitHub Pages 官方预览：https://binggao2027.github.io/team-pulse/**

备用预览：https://team-pulse-preview.app.workbuddy.host/?sharecode=JAUXYZIHWZ

页面里嵌了完整可交互的演示：切换身份、填写今日工作、更新项目进展、发表建议，都能直接试。演示使用虚构数据和本地模拟存储，不依赖任何后端。

- GitHub 仓库：https://github.com/binggao2027/team-pulse
- Pages 已开启，来源为 `main` 分支 `/ (root)`；根目录的 `.nojekyll` 确保静态文件直接发布，无需任何构建步骤。

---

## 它解决什么

| 团队办公的老问题 | 这个方案的做法 |
| --- | --- |
| 群里问进度，答案会沉底 | 一页看完今日进度流，按人和项目分组 |
| 周报靠回忆，细节全丢 | 每天只需一句话，历史自动形成时间轴 |
| 项目卡住没人知道 | 持续项目带起止日期，临近到期自动进提醒面板 |
| 提醒靠人喊，得罪人还容易漏 | 企业微信 / 飞书 / 钉钉群机器人每天只提醒没填的人 |

不做审批、不做考勤、不做 OKR 打分。只把「做到哪」这件事做扎实。

## 核心设计

- **今日其他工作**：当天记、当天清，一件一行。
- **持续项目**：只有跨天推进的事才建，每天在下面写一句进展；历史折叠保留。
- **双通道提醒**：应用内只显示与你相关的待办；群里按团队维度汇总，一天一次。
- **成员即姓名**：打开链接选择自己的名字就能填，不用注册账号。
- **分享图**：一键生成日报图和入口图，直接发到群里。

## 三种场景预设

| 预设 | 适用 | 提醒节奏 |
| --- | --- | --- |
| `department` 部门日常版 | 成员固定的部门日报 / 周报 | 工作日 17:00 |
| `project` 项目攻坚版 | 有起止日期、要向相关方同步状态的项目组 | 工作日 17:30 |
| `taskforce` 专项小组版 | 为一个方案临时组建的小群，关闭 AI 助手 | 每天 18:00 |

详见 [`references/presets.md`](references/presets.md)，完整设计见 [`docs/DESIGN.md`](docs/DESIGN.md)。

## 视觉体系

「深海青 + 琥珀」：青蓝色承担全部主界面，琥珀色**只**用于「今日进展」这一处高亮，让注意力第一眼落在今天做了什么。图标是「上升趋势线 + 三个团队节点」，由 [`scripts/make_icons.py`](scripts/make_icons.py) 生成。

## 快速开始

```bash
# 1. 复制示例配置并填写（团队名、成员、云连接、主题色）
cp config.example.json team.config.json

# 2. 构建
python scripts/init_workspace.py --config team.config.json --out dist

# 3. 把 dist/ 发布为静态站点，得到域名和分享码

# 4. 回填 workspace.endpoint / shareCode / appUrl，重新构建并发布
```

`dist/` 是纯静态文件，可放任意静态托管。云数据库建表字段见 [`references/cloud-setup.md`](references/cloud-setup.md)。

## 群机器人提醒

```bash
python scripts/notify.py --config dist/notify.config.json --mode preview
python scripts/notify.py --config dist/notify.config.json --mode send
```

支持企业微信 / 飞书 / 钉钉官方机器人 Webhook。**不模拟点击微信客户端**；微信个人群没有官方机器人接口，详见 [`references/bot-webhooks.md`](references/bot-webhooks.md)。

## 目录结构

```
.
├── index.html                 # GitHub Pages 门面页（痛点 + 在线预览）
├── SKILL.md                   # WorkBuddy Skill 入口
├── demo/                      # 免云环境的可交互演示
├── app/                       # 通用应用模板（零品牌硬编码）
├── scripts/
│   ├── init_workspace.py      # 配置 → 可部署产物
│   ├── notify.py              # 群机器人提醒
│   └── make_icons.py          # 图标生成
├── templates/presets/         # 三种场景预设
├── references/                # 建表、机器人、商业化说明
└── docs/DESIGN.md             # 定制设计方案
```

## 作为 Skill 使用

把整个仓库目录作为 Skill 安装到 WorkBuddy，或复制到 `~/.workbuddy/skills/team-pulse-builder/`。之后说「帮我做一个团队进展同步工具」即可触发搭建流程：问清团队名 / 场景 / 成员 / 提醒渠道 → 生成配置 → 构建 → 部署 → 安全检查。

## 隐私与边界

- 仓库内没有任何真实姓名、手机号、群名、Webhook、二维码或填报数据。
- 演示页里的「远航科技」及五位成员全部虚构。
- `publishableKey` 与 `shareCode` 是公开可用的前端配置，不是管理员密钥。
- 填报数据归团队所有；本项目不持有任何团队数据。

## 收费边界（探索中）

核心代码与 Skill **永久 MIT 开源**。增值服务只针对「不想自己折腾」的部分，价格刻意压低：托管 ¥19/人/月（10 人以内 ¥199/年包干）、AI 摘要 ¥29/团队/月、私有化 ¥1999 起。详见 [`references/monetization.md`](references/monetization.md)。

## License

[MIT](LICENSE)
