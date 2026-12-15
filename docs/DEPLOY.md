# 部署与回滚

日常发布先看本页前三节。新机从[首次接入](#首次接入)开始。示例以 Ubuntu 24.04、Python 3.12、PostgreSQL 16 为准。请将示例域名替换为实际站点。服务器地址、密钥与备份留在仓库外。

## 日常发布

| 变更 | 操作 | 验收 |
| --- | --- | --- |
| 文档、前端 | PR 的前后端检查通过后合并。跟进 `main` 的 [Actions](../.github/workflows/ci.yml) | 确认 `Deploy frontend` 实际执行，再核对线上版本。无需重启后端或重载 Nginx。 |
| 后端 | 按[后端更新](#后端更新)部署指定提交。涉及结构变更时先备份。 | 检查服务、数据、契约和旧前端兼容性。 |
| 前后端契约同时变化 | 先更新兼容旧前端的 API，核对线上 `/openapi.json`，再从最新 `main` 手动运行工作流并取消 `verify_only` | 核对两端版本。契约不匹配会阻止前端切换。 |

[发布脚本](../deploy/frontend-release.sh)按提交 SHA、运行 ID 和尝试次数创建独立目录。上传时 rsync 比对当前版本的内容并在服务器内复制相同文件。通过数据库和契约检查后才切换 `frontend-releases/current`。切换后版本或深链接验证失败会恢复原链接。

**绿色工作流仍需核对版本。** 新提交可能使旧部署提前退出，`verify_only` 只验证上传和当前站点，关闭 `FRONTEND_CD_ENABLED` 也会跳过自动发布。首次上传或字体变化时可在日志中查看 `Literal data`。

## 上线验收

在已同步远端的本地仓库执行。确认本次合并仍是最新的 `origin/main`，若已有更新版本，请先查明对应的发布记录。

```bash
site=https://beitie.example.com
expected="$(git rev-parse origin/main)"
curl -fsS "$site/api/health" | jq -e '.status == "ok" and .database == "ok"'
test "$(curl -fsS "$site/revision.txt")" = "$expected"
curl -fsS "$site/works" | grep -F 'id="root"'
curl -fsS "$site/api/works?page=1&limit=1" | jq -e 'has("items") and has("total")'
```

任一步失败都先查日志。`/api/health` 在数据库断开时也能返回 HTTP 200。浏览器直达并刷新作品、书家和笔记详情，检查首屏 JS、窄屏导航、地图和列表回退。`index.html` 应重新验证，带哈希资源可长期缓存。`API_DOCS_ENABLED=false` 关闭 `/api/docs`，发布校验仍需 `/openapi.json`。

## 回滚

- **自动发布的前端**　确认没有发布任务正在切换版本，检查 `current` 和 `previous` 的目标。执行 `sudo -u beitie-frontend /usr/local/bin/beitie-frontend-release rollback`，再按上一版本 SHA 验收。该命令交换两个链接，重复执行会切回来。若回到初始 `baseline` 且没有版本文件，核对入口和资源。
- **旧手动站点**　只有 Nginx 仍读取 `/var/www/beitiezhijian/dist` 时才恢复保存的旧 `dist`。自动发布启用后，替换这里的文件对线上无效。
- **后端**　先确认旧代码能否读当前库。兼容时切回已记录的提交及其生产锁文件，重启并验收。不兼容时停止服务，按[备份与恢复](#备份与恢复)处理。保留失败版本、备份及验证记录，避免对有数据的库盲目降级。

## 后端更新

只在已授权的服务器上操作。记录当前提交和迁移版本，确认工作区干净。获取发布提交并核对 SHA 后再切换，保留 `backend/.env` 和 `.venv`。以下 Bash 命令沿用内测机的目录和运行账号。

```bash
repo=/srv/beitiezhijian
cd "$repo/backend"
sudo -u beitie git status -sb
sudo -u beitie git rev-parse HEAD
sudo -u beitie git fetch origin main --tags
# 输入已批准的完整提交 SHA，确认它属于 main 的历史
read -rp "Release SHA: " release_sha
[[ "$release_sha" =~ ^[0-9a-f]{40}$ ]] &&
  sudo -u beitie git merge-base --is-ancestor "$release_sha" origin/main &&
  sudo -u beitie git checkout --detach "$release_sha" &&
  sudo -u beitie .venv/bin/python -m pip install -r requirements-prod-lock.txt
```

确认代码和依赖更新成功。有迁移时先完成备份并评估停机窗口。仅在迁移进程里使用 owner，应用配置始终使用只读账号。首次建库也用下列命令。

```bash
cd /srv/beitiezhijian/backend
migrate() {
  sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
    DATABASE_URL=postgresql+psycopg://beitie_owner@127.0.0.1:5432/beitiezhijian \
    .venv/bin/python -m alembic "$@"
}
migrate current
migrate upgrade head && migrate current
```

确认版本到达 `head`。已安装服务时执行 `sudo systemctl restart beitiezhijian`，检查 `systemctl status beitiezhijian`、`journalctl -u beitiezhijian -n 100` 及本机 `http://127.0.0.1:8000/api/health`，再做站点验收。

## 备份与恢复

每次生产迁移前备份，另设定时任务和异地副本。下列命令只对新建的演练库执行恢复。先确认库名没有被占用，创建失败就停止。

```bash
dump=/var/backups/beitiezhijian/beitiezhijian-$(date +%F-%H%M%S).dump
dbtool() {
  sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass "$@"
}
dbtool pg_dump -h 127.0.0.1 -U beitie_backup -Fc -d beitiezhijian -f "$dump" &&
  sudo -u beitie test -s "$dump" &&
  dbtool pg_restore --list "$dump" >/dev/null
```

确认以上命令成功，记录备份时间和原库关键表的行数，再验证恢复。

```bash
sudo -u postgres createdb -O beitie_owner beitiezhijian_restore &&
  dbtool pg_restore -h 127.0.0.1 -U beitie_owner -d beitiezhijian_restore \
    --exit-on-error --no-owner --no-acl "$dump" &&
  dbtool psql -h 127.0.0.1 -U beitie_owner -d beitiezhijian_restore \
    -c 'SELECT count(*) FROM works' -c 'SELECT * FROM alembic_version'
```

演练后核对行数、版本和抽样记录，确认目标再清理临时库。生产恢复需单独批准、停服并保留原库。优先恢复到新库，重新应用只读授权和默认权限，验证后再切换连接。确认旧库可回退，再重启并复验。

## 首次接入

### 1. 目录与依赖

应用账号 `beitie` 运行 API，发布账号 `beitie-frontend` 只管理静态版本。Uvicorn 和 PostgreSQL 仅监听回环地址。配置网络访问时保留已验证的 SSH 管理通道。

```bash
sudo apt update
sudo apt install -y nginx postgresql-16 postgresql-client-16 python3.12-venv \
  rsync curl jq certbot git ca-certificates
sudo useradd --system --home-dir /srv/beitiezhijian --shell /usr/sbin/nologin beitie
sudo install -d -o beitie -g beitie /srv/beitiezhijian
sudo install -d -m 700 -o beitie -g beitie /var/{lib,backups}/beitiezhijian
sudo -u beitie git clone https://github.com/yang963852/beitiezhijian.git /srv/beitiezhijian
cd /srv/beitiezhijian/backend
sudo -u beitie python3.12 -m venv .venv
sudo -u beitie .venv/bin/python -m pip install -r requirements-prod-lock.txt
```

### 2. PostgreSQL 与应用配置

新实例用 `sudo -u postgres psql` 交互执行以下语句。`beitie_owner` 建表和恢复，`beitie_app` 读数据，`beitie_backup` 在本库备份。迁移前先设默认权限，保证以后由 owner 建的表也可读取。已有库先核实现有角色和授权，勿重复建库。

```sql
CREATE ROLE beitie_owner  LOGIN;
CREATE ROLE beitie_app    LOGIN;
CREATE ROLE beitie_backup LOGIN;

\password beitie_owner
\password beitie_app
\password beitie_backup

CREATE DATABASE beitiezhijian
  OWNER beitie_owner
  ENCODING 'UTF8'
  TEMPLATE template0;

REVOKE ALL ON DATABASE beitiezhijian FROM PUBLIC;
GRANT CONNECT ON DATABASE beitiezhijian TO beitie_owner, beitie_app, beitie_backup;

\connect beitiezhijian

ALTER SCHEMA public OWNER TO beitie_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO beitie_owner;
GRANT USAGE ON SCHEMA public TO beitie_app, beitie_backup;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO beitie_app, beitie_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO beitie_app, beitie_backup;

ALTER DEFAULT PRIVILEGES FOR ROLE beitie_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO beitie_app, beitie_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE beitie_owner IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO beitie_app, beitie_backup;

ALTER ROLE beitie_app SET default_transaction_read_only = on;
ALTER ROLE beitie_backup SET default_transaction_read_only = on;
```

按内测机约定，在仓库外配置 `/var/lib/beitiezhijian/.pgpass`，属主 `beitie`，权限 `0600`。每行格式为 `127.0.0.1:5432:库名:角色:密码`。为生产库配置 owner、backup，为演练库 `beitiezhijian_restore` 配置 owner。密码中的 `:` 和 `\` 分别写成 `\:` 和 `\\`。不要把密码写进命令参数、日志或仓库。共享运行账号会让 API 进程也能读到运维凭据，正式环境建议将迁移和备份交给独立运维账号，并同步调整相关命令和目录属主。

仅首次创建 `backend/.env` 时执行下面的命令，输入只读角色的原始密码。生产用 Nginx 提供静态页面，不设置 `FRONTEND_DIST`。两进程按[默认连接池](../backend/.env.example)最多占用 30 个数据库连接。

```bash
sudo -u beitie bash -c '
umask 077
read -rsp "beitie_app 密码: " app_pw
echo
encoded=$(printf "%s" "$app_pw" | jq -sRr @uri)
unset app_pw
printf "%s\n" \
  "DATABASE_URL=postgresql+psycopg://beitie_app:${encoded}@127.0.0.1:5432/beitiezhijian" \
  "API_DOCS_ENABLED=false" \
  "DB_STATEMENT_TIMEOUT_MS=5000" \
  > /srv/beitiezhijian/backend/.env
unset encoded
'
sudo chmod 600 /srv/beitiezhijian/backend/.env
```

按[后端更新](#后端更新)中的迁移命令初始化空库。不要将合成测试数据导入生产。安装[服务单元](../deploy/systemd/beitiezhijian.service)后确认数据库可达。

```bash
sudo install -m 644 /srv/beitiezhijian/deploy/systemd/beitiezhijian.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now beitiezhijian
curl -fsS http://127.0.0.1:8000/api/health | jq -e '.database == "ok"'
```

### 3. 首个静态版本与站点

1. 新站在构建机用 Node.js 26 进入 `frontend`，执行 `npm ci` 和 `npm run build`。可选的 `VITE_TIANDITU_KEY` 必须在构建前设置并限制域名和配额。用同次构建的提交 SHA 写入 `dist/revision.txt`。已有站点用当前完整静态产物作为基线。
2. 创建专用发布账号 `beitie-frontend`，仅允许专用 SSH 公钥，`authorized_keys` 使用 `restrict`，不授予 sudo 和数据库权限。将[发布脚本](../deploy/frontend-release.sh)以 root 所有、`0755` 安装到 `/usr/local/bin/beitie-frontend-release`。脚本变更后需单独更新服务器副本。
3. 让发布账号拥有 `/var/www/beitiezhijian/frontend-releases`，并允许 Nginx 读取。将静态产物的**内容**复制到其中的 `baseline/`，确认有 `baseline/index.html` 和 `baseline/assets/`。在发布目录中以发布账号执行 `ln -s baseline current`。保留旧站点作为回退。
4. 确认域名解析、托管商接入条件及 80/443 可用。首次签发证书时先用仅监听 80 的临时站点，将 `/.well-known/acme-challenge/` 指向 webroot `/var/www/certbot`。验证 HTTP 可达后执行 `sudo certbot certonly --webroot -w /var/www/certbot -d beitie.example.com`。
5. 复制 [Nginx 模板](../deploy/nginx/beitiezhijian.conf)，替换域名和证书路径。**将模板的静态根 `/var/www/beitiezhijian/dist` 改为 `/var/www/beitiezhijian/frontend-releases/current`**，保留校验目录、SPA 回退、`/api/` 和 `/openapi.json` 反代。停用临时配置，启用正式站点，运行 `sudo nginx -t && sudo systemctl reload nginx` 和 `sudo certbot renew --dry-run`。

### 4. GitHub Actions

- 创建仅允许 `main` 的环境 `production-frontend`。设置环境 Secrets `FRONTEND_DEPLOY_HOST`、`FRONTEND_DEPLOY_KEY`、`FRONTEND_DEPLOY_KNOWN_HOSTS`、`FRONTEND_SMOKE_HOST`。通过可信通道核对服务器主机公钥。非默认 SSH 端口另设 `FRONTEND_DEPLOY_PORT`。地图可选 `VITE_TIANDITU_KEY`。
- 在 `CI and frontend deployment` 选择 `main`，首次运行勾选 `verify_only`。确认上传、API 契约、数据库和当前入口检查成功后，设置仓库变量 `FRONTEND_CD_ENABLED=true`。取消勾选后再运行一次并做[上线验收](#上线验收)。
- 需要临时手动发布时，先暂停自动发布并等在途任务结束。静态根必须与实际 Nginx 配置一致。
