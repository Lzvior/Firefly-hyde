# 部署方案：统一管理后台（`admin/`），支持 EdgeOne Pages（OC 构建）与独立服务器 + EdgeOne 边缘加速回源

本仓库使用**唯一一套管理后台源码（`admin/`）**，构建期按目标模式装包，支持两种部署形态（已移除 Cloudflare Pages / Workers 版本）：

| 模式 | 目标环境 | 后台运行方式 | 构建命令 | 产物 |
|---|---|---|---|---|
| **A. EdgeOne Pages / OC 构建** | 腾讯 EdgeOne Pages | 构建期自动拆分为 `dist/edge-functions` + `dist/cloud-functions` + `dist/middleware.js` | `BUILD_ADMIN=1 pnpm build`（或 `pnpm build:admin:edgeone`） | `dist/`（含静态站 + `admin/` + 函数 + 产物专用 `edgeone.json`） |
| **B. 独立服务器 + EdgeOne 边缘加速** | 自有 Linux VPS（Nginx + Node.js 22+） | Nginx 托管 `dist/` 静态站与 `/admin/`，`/api/*` 反向代理至 `admin/server.mjs`（systemd 托管） | `BUILD_ADMIN=server pnpm build`（或 `pnpm build:admin:server`） | `dist/` 纯静态目录 + `admin/server.mjs` + `admin/functions/` |

---

## 1. 模式 A：EdgeOne Pages / OC 边缘加速构建

1. 仓库根目录 [`edgeone.json`](edgeone.json) 已配置：
   - `"buildCommand": "BUILD_ADMIN=1 pnpm build"`
   - `"outputDirectory": "dist"`
   - `"cloudFunctions": { "nodejs": { "maxDuration": 120 } }`
   - `/api/*` 与 `/admin/*` 禁止边缘缓存（`Cache-Control: no-store, max-age=0`，`cacheTtl: 0`），静态资源长缓存 `immutable`。
2. `scripts/assemble-admin-dist.mjs` 在 `BUILD_ADMIN=1` 时会自动：
   - 构建 `admin/` 前端到 `dist/admin/`
   - 打包 `isomorphic-git` bundle 到 `admin/functions/_shared/vendor/isomorphic-git.bundle.js`
   - 按是否含本地 `import` 自动拆分 `admin/functions/api/**` 到 `dist/edge-functions/` 与 `dist/cloud-functions/`
   - 复制 `admin/edgeone/middleware.js` 到 `dist/middleware.js`（自动放行静态 `/api/*.json`）
   - 合并根目录 `edgeone.json` 与 `admin/edgeone/edgeone.json`，剔除 `buildCommand` / `outputDirectory` 生成产物专用 `dist/edgeone.json`
   - 生成 `dist/package.json`（`type: "module"`）
3. 在 EdgeOne Pages 项目控制台绑定 KV 命名空间 `firefly_kv` 并配置环境变量：
   - 必填认证：`ADMIN_USERNAME`、`ADMIN_PASSWORD_HASH`、`JWT_SECRET`
   - Git 读写通道：`CNB_TOKEN`、`CNB_REPO`、`CNB_BRANCH`（或 `GIT_REMOTE_URL` 指向 GitHub 仓库）
   - 可选：`PUBLIC_ALLOWED_ORIGIN`、`WECHAT_WORK_WEBHOOK`、`FRIEND_APPLY_WEBHOOK`
    - 图床凭据不在环境变量：外部图床 Token / EdgeOne-Imgbed 上传码与访问密码随「系统设置 → 图床配置」存于 KV（`image_hosting_config`）
4. 生成密码哈希：
   ```bash
   cd admin && node scripts/generate-password-hash.mjs "<你的明文密码>"
   ```
5. CLI 部署与验收：
   ```bash
   BUILD_ADMIN=1 pnpm build
   npx edgeone pages deploy ./dist --name <项目名> --token <TOKEN>
   npx tsx scripts/verify-deploy.ts
   ```

---

## 2. 独立服务器模式（Nginx + Node.js）

独立服务器模式支持自托管博客与管理后台。服务器地址、SSH 端口、账号、私钥、环境文件和运行时凭据应保存在管理员本机或服务器私有配置中，不写入仓库。

### 2.1 发布结构

服务器需要 Node.js 22.23+、Nginx 和 `admin/server.mjs`。Nginx 托管 `dist/` 静态站点与 `/admin/`，并将动态 `/api/*` 请求转发给后台 Node 服务。发布时将构建产物放入版本目录，再通过原子切换启用新版本；发布检查失败时应恢复上一版本。Nginx、systemd、数据目录及监听端口由服务器侧配置管理。

仓库中的服务器端部署工具位于 [`scripts/server/`](scripts/server/)：

- [`bootstrap-debian.sh`](scripts/server/bootstrap-debian.sh)：初始化服务器运行环境、服务账户及部署入口；
- [`package-release.sh`](scripts/server/package-release.sh)：将指定提交对应的构建产物打包；
- [`receive-release.sh`](scripts/server/receive-release.sh)：服务器接收发布包并交由激活流程处理；
- [`verify-and-activate.mjs`](scripts/server/verify-and-activate.mjs) 与 [`activate-release.mjs`](scripts/server/activate-release.mjs)：激活版本、健康检查及失败回滚；
- [`firefly-admin.service`](scripts/server/firefly-admin.service)：后台 API 的 systemd 服务模板；
- [`firefly.nginx.conf`](scripts/server/firefly.nginx.conf)：Nginx 站点配置模板。

### 2.2 初始化

将 [`scripts/server/`](scripts/server/) 部署工具通过管理员本机的私有运维流程送到目标服务器，并按该服务器的发行版和安全策略执行初始化。初始化脚本支持 Debian/Ubuntu 与使用 `dnf` 的发行版；可选传入管理员自己的 Ed25519 公钥，部署授权仅限运行接收脚本。

```bash
sudo bash scripts/server/bootstrap-debian.sh
sudo bash scripts/server/bootstrap-debian.sh ~/.ssh/id_ed25519.pub
```

初始化时设置后台登录凭据。认证哈希、JWT 密钥、Git 写入凭据和内容数据应放在服务器私有环境文件或持久化数据目录；不要把它们提交到仓库。后台配置和内容源迁移使用管理后台的导出与导入功能。

后台仅对允许的管理入口开放访问。请按实际网络拓扑配置 Nginx 访问控制，避免未经授权的公网访问；SSH 隧道或固定出口访问方式由管理员保存在本机私有配置中。

### 2.3 手动发布

推送 Git 仓库不会自动更新独立服务器。更新网站时，在本地构建服务器模式产物并打包，再使用管理员本机私有的连接配置上传。仓库不保存服务器地址、SSH 端口、账号或私钥。

```bash
pnpm install --frozen-lockfile
pnpm --dir admin install --frozen-lockfile
BUILD_ADMIN=server SKIP_ADMIN_INSTALL=1 pnpm build
COMMIT_SHA=$(git rev-parse HEAD)
bash scripts/server/package-release.sh "$COMMIT_SHA" /tmp/firefly.tar.gz

# SERVER_HOST、SERVER_PORT、DEPLOY_USER 和 SSH 配置仅从本机私有配置取得。
ssh -p "$SERVER_PORT" "$DEPLOY_USER@$SERVER_HOST" "deploy $COMMIT_SHA" < /tmp/firefly.tar.gz
```

部署成功后，应验证 `/api/health`、`/release-version.txt`、博客首页和 `/admin/` 静态资源；服务器服务日志用于上线后排障。具体地址和访问参数只保存在本机私有运维配置中。

后台内容源可选择「服务器」，内容会写入服务器配置的持久化目录。后台 API 可直接读取服务器目录；静态前台页面在重新构建并发布前仍显示当前静态产物。构建钩子和内容目录等运行参数通过服务器私有环境文件配置。

## 3. 本地开发

```bash
# 终端 1：启动本地后台 API（默认监听 http://127.0.0.1:8788）
pnpm start:admin

# 终端 2：启动后台前端（Vite 5173，默认代理 /api -> 8788）
cd admin && pnpm dev
```
