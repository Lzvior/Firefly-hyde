# 导航与内容存储改版实施记录

日期：2026-12-06

## 已实现

- 全站顶栏改为分段胶囊布局：左侧站点标志，中间横向导航，右侧工具、调色盘、搜索和主题。
- 桌面中段导航在超出宽度时保留横向滚动，鼠标滚轮会转换为横向滚动。
- 手机端新增底部主页／设置／菜单胶囊，菜单使用同一份导航配置。
- 导航顺序调整为：主页、导航、文章、社交、动态、关于、其他。
- 新增 `/list/` 文档页、`/graph/` 图谱页、`/collections/` 书签导航页。
- 旧分类、标签、系列页面下线；文章分类链接改为归档筛选，分类总入口改为图谱。
- 后台新增内容存储设置：GitHub／服务器，以及服务器实时发布／自动重建两种方式。
- 后台新增版本化 JSON 导入导出接口，状态和备份保存在现有服务器 KV 文件中。
- 环境变量模板更新为 `lzvior`、私有仓库 `https://github.com/Lzvior/Firefly-hyde.git`。密码只通过 `ADMIN_PASSWORD_HASH` 配置，不写入仓库。

## 服务器上线前操作

1. 用 `admin/scripts/generate-password-hash.mjs` 为密码 `lfz` 生成 PBKDF2 哈希。
2. 把 `ADMIN_USERNAME=lzvior`、生成的 `ADMIN_PASSWORD_HASH` 和现有 `JWT_SECRET` 写入服务器 `/etc/firefly-admin.env`。
3. 确认 `GIT_REMOTE_URL=https://github.com/Lzvior/Firefly-hyde.git` 和对应的 GitHub PAT 写入服务器环境。
4. 重启 `firefly-admin.service` 后验证新账号登录，再在后台设置页选择内容源和发布方式。

明文密码、PAT、JWT 和哈希不进入 Git 历史或备份文件。
