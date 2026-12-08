# 前后端独立部署设计

日期：2026-12-08

## 目标

将博客前端和管理后台构建为两份可独立部署的产物：前端面向 EdgeOne CO/Pages 等静态托管；后台面向独立 Node 服务器，并保留现有 EdgeOne Functions 装配能力。

## 产物

- `release/frontend/`：Astro 静态站点，不包含后台服务代码。
- `release/backend/`：后台 Vite UI、`server.mjs`、`content-store.mjs`、API Functions、种子目录和 isomorphic-git bundle。
- `BUILD_ADMIN=edgeone`：继续生成 EdgeOne 静态站点与 Functions 装配产物。

服务器地址、端口、账号、密钥和域名只从本机或部署平台私有环境读取，不写入产物或仓库。

## 部署边界

Cloudflare Workers 和 Vercel 当前没有可验证的运行时入口，因此本次不生成伪兼容包；后续若新增对应入口，再单独接入。独立服务器与 EdgeOne 是当前可验证的后台部署目标。

## 验证

分别检查前端产物是否包含 `index.html`，后台产物是否包含 `admin/server.mjs`、API 路由和 vendor bundle；运行后台 TypeScript 编译及 Astro 构建。
