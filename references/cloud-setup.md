# 云数据库与部署说明

## 一、这张应用依赖什么

应用是纯静态文件，但数据存在 WorkBuddy 云数据库里。需要三样东西：

1. **托管域名**：部署静态站点后得到，例如 `https://team-demo.app.workbuddy.host`。
2. **publishableKey**：形如 `wbpk_xxx`，可在公开的前端代码里使用，不是管理员密钥。
3. **shareCode**：分享码，作用是让静态资源和云表只能被拿到链接的人访问。

这三项写在 `team.config.json` 的 `workspace` 里，构建时生成 `config.js`。**不要把它们当成秘密，但也不必贴到公开群里。**

## 二、需要创建的表

| 表名 | 用途 | 关键字段 |
| --- | --- | --- |
| `progress_people` | 成员档案 / 角色 | `author_key`（姓名）、`name`、`role` |
| `progress_entries` | 历史填报汇总 | `author_key`、`day` |
| `progress_daily_items` | 今日其他工作，一件一行 | `author_key`、`day`、`content`、`created_at` |
| `progress_projects` | 持续项目 | `author_key`、`title`、`start_date`、`deadline`、`status`、`note` |
| `progress_project_updates` | 每日项目进展 | `author_key`、`project_id`、`day`、`content` |
| `progress_comments` | 评论 | `author_key`、`target_id`、`content` |
| `progress_likes` | 点赞 | `author_key`、`comment_id` |

`author_key` 统一使用中文姓名，与成员选择身份时写入的值一致。这是整套应用的身份主键。

## 三、REST 读取方式

匿名读接口（publishable key 放在请求头）：

```bash
curl -H "x-wb-webapp-access-key: $PUBLISHABLE_KEY" \
  "https://<你的域名>/.cloud/database/rest/progress_people?select=*&limit=500"
```

应用内部由 WorkBuddy Cloud SDK 完成同样的调用。SDK 在构建时随 `dist/assets/wbcloud-sdk.js` 一起产出；运行时还有两个公共 CDN 兜底，但**不建议依赖兜底**——微信内置浏览器和弱网环境经常拿不到 CDN，会出现「SDK 加载失败」。构建时把 SDK 放进产物是必要的。

## 四、读取失败的兜底

应用对每张表都做了 8 秒超时。某张表读不到时：

- 沿用上一次成功的数据（localStorage），不白屏；
- 页面顶部出现「部分数据暂时没同步上」的提示条；
- 后续自动重试。

这个设计是为了应对托管服务冷启动偶发 502，不要删掉。

## 五、部署顺序（重要）

1. 先用占位 `workspace` 构建，拿到 `dist/`。
2. 部署 `dist/`，得到真实域名与分享码。
3. 回填真实 `workspace` 后**重新构建并重新部署**。
4. 打开链接确认：标题是团队名、成员下拉有名单、能写入一条测试数据。
5. 最后把入口二维码换掉：`init_workspace.py` 会按 `workspace.appUrl` 在构建时生成 `assets/qr.png`。

## 六、版本与缓存

`deployment.version` 每次改动加 1。构建器会把它写进 `index.html`、`styles.css`、`app.js`、`sw.js` 的资源版本号和 `CACHE` 名。用户刷新一次即可拿到新版；PWA 桌面图标若仍显示旧版，完全退出再打开。

## 七、数据归属

所有填报数据归使用者团队所有，存在使用者自己的云数据库实例里。本仓库只提供代码模板，不持有任何团队的数据。
