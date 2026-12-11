# 部署到服务器（内测）

本文档面向首次把「碑帖之间」部署到内测服务器的维护者。默认支持并推荐 Ubuntu 24.04（自带 Python 3.12 与 PostgreSQL 16）；Ubuntu 22.04 需要额外添加 Python 3.12 源（如 deadsnakes PPA），PostgreSQL 16 从 PGDG 源安装。服务器为 4 核 / 4 GB 内存 / 3 Mbps，Node.js 26 只在构建机使用。

> **ICP 备案是大陆服务器的前置条件**：服务器位于中国大陆时，域名必须先完成 ICP 备案，才能通过 80/443 对外提供网页服务。备案审核期间，腾讯云等云厂商会拦截未备案域名的网页访问，HTTP-01 校验、证书签发与 HTTPS 均无法完成；这不是服务器配置问题。实测过程与结论见第 14 节。

约定：

- 示例域名统一写作 `beitie.example.com`，部署时整体替换为真实域名。
- 仓库与后端目录统一为 `/srv/beitiezhijian`；前端静态产物在 `/var/www/beitiezhijian/dist`，数据库备份在 `/var/backups/beitiezhijian`（均在仓库之外）。
- 命令默认以有 sudo 权限的部署账号执行；后端进程以系统用户 `beitie` 运行。
- 示例密码均为占位符，禁止提交真实凭据；命令行示例不出现明文密码——迁移、备份与手工 `psql` 的密码由 `.pgpass` 提供，应用密码只写在权限 600 的 `backend/.env`，角色密码用 psql 的 `\password` 交互设置。`.pgpass` 与 `backend/.env` 的密码值由 `read -s` 静默录入，不进入 shell 历史；包含 `read` 的命令文本仍可能被记录，敏感环境请先 `set +o history`。

## 0. 部署拓扑

```text
浏览器 --HTTPS--> Nginx :443
                    ├── /assets/、/          → /var/www/beitiezhijian/dist（SPA，try_files 回退 index.html）
                    └── /api/、/openapi.json → 127.0.0.1:8000 Uvicorn（2 workers）
                                                      └── PostgreSQL 127.0.0.1:5432（只读运行账号）

备份（不在 Web 链路中）：/var/backups/beitiezhijian（pg_dump，属主 beitie，0700）
```

对外只开放 80/443，8000 与 5432 只监听回环地址。**不要用 FastAPI 的 `FRONTEND_DIST` 在生产托管前端**：它没有 SPA 回退，`/works` 等深链接会 404；生产静态站点由 Nginx 负责。

## 1. 前置条件与目录

DNS 先将域名 A/AAAA 记录指向服务器公网 IP。系统包（Ubuntu 24.04 为默认目标，自带 Python 3.12 与 PostgreSQL 16；Ubuntu 22.04 需先添加 Python 3.12 源，如 deadsnakes PPA，并从 PGDG 源安装 PostgreSQL 16）：

```bash
sudo apt update
sudo apt install -y nginx postgresql-16 postgresql-client-16 \
  python3.12 python3.12-venv rsync curl jq certbot git ca-certificates
```

创建系统用户并获取代码（以 `beitie` 身份 clone，避免后续 `git pull` 与文件属主不一致）：

```bash
sudo useradd --system --home-dir /srv/beitiezhijian --shell /usr/sbin/nologin beitie
sudo install -d -o beitie -g beitie /srv/beitiezhijian
sudo -u beitie git clone <仓库地址> /srv/beitiezhijian
sudo -u beitie git -C /srv/beitiezhijian checkout <发布标签或分支>

# 静态产物与备份都放在仓库之外：
# - 静态根在 /var/www，Ubuntu 自带的 Nginx AppArmor 配置允许读取；
# - 备份目录属主 beitie、权限 0700，git clean 或重新 clone 不会误删。
sudo install -d /var/www/beitiezhijian
sudo install -d -m 700 -o beitie -g beitie /var/backups/beitiezhijian
```

若仓库为私有，需先为 `beitie` 配置只读 deploy key（或由部署账号拉取后再 `chown -R beitie:beitie /srv/beitiezhijian`），否则后续 `git pull/fetch` 会失败。

若不用 git，可把仓库 rsync 到 `/srv/beitiezhijian`，但**不要加 `--delete`**，否则会删掉 `.venv` 与 `.env`。也可直接拷贝发布包，只要目录结构与上表一致。

目录结构：

```text
/srv/beitiezhijian/            # git clone 的仓库
├── backend/                   # FastAPI 代码、.venv、.env
├── frontend/                  # 前端源码（构建产物不放在这里）
├── deploy/                    # 本仓库的 Nginx 与 systemd 配置
└── docs/                      # 部署与设计文档

/var/www/beitiezhijian/        # Nginx 静态根（仓库之外）
└── dist/                      # 只放构建产物

/var/backups/beitiezhijian/    # pg_dump 产物（仓库之外，属主 beitie，0700）
└── *.dump
```

前端文件需要被 Nginx worker（通常是 `www-data`）读取，目录必须可遍历；上传后执行 `chmod -R a+rX` 即可。

## 2. 构建前端并上传

在装有 Node.js 26 的构建机上：

```bash
source ~/.nvm/nvm.sh && nvm use 26
cd frontend
npm ci

# 内测需要地图时，构建前在 frontend/.env.local 写入 VITE_TIANDITU_KEY，
# 或在命令行传入（Key 是构建时变量，构建后再改服务器环境变量无效）：
VITE_TIANDITU_KEY='<天地图浏览器 Key>' npm run build
```

不配置 Key 也能构建，访碑页会自动回退为地点列表。不要把真实 Key 提交到仓库。

上传并切换产物（服务器保留上一版用于回滚）：

```bash
# 构建机
rsync -az --delete frontend/dist/ deploy@server:/tmp/beitie-dist/

# 服务器
sudo mkdir -p /var/www/beitiezhijian
if [ -d /var/www/beitiezhijian/dist ]; then
  sudo rm -rf /var/www/beitiezhijian/dist.prev
  sudo mv /var/www/beitiezhijian/dist /var/www/beitiezhijian/dist.prev
fi
sudo rsync -a /tmp/beitie-dist/ /var/www/beitiezhijian/dist/
sudo chown -R root:root /var/www/beitiezhijian/dist
sudo chmod -R a+rX /var/www/beitiezhijian/dist
```

## 3. PostgreSQL 角色与库

使用三个角色，职责分离：

- `beitie_owner`：迁移账号，拥有数据库与表，只在执行 `alembic upgrade` 与恢复时使用。
- `beitie_app`：运行账号，只读；API 进程只使用它。
- `beitie_backup`：备份账号，通过 PostgreSQL 16 预定义角色 `pg_read_all_data` 读取全部表和序列，只用于 `pg_dump`。

只读由两层保证：对象权限（`beitie_app` 显式 `SELECT`，`beitie_backup` 通过 `pg_read_all_data`）并用 `default_transaction_read_only=on` 作为会话级兜底。后者可以被会话自行关闭，不是硬安全边界，真正的边界是权限授予。

以 postgres 超级用户执行：

```bash
sudo -u postgres psql
```

```sql
-- 不在 SQL 文本里写密码：先建角色，再用 \password 交互设置（见本节末尾说明）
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

-- 迁移账号拥有 public schema；运行与备份账号只有 USAGE
ALTER SCHEMA public OWNER TO beitie_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO beitie_owner;
GRANT USAGE ON SCHEMA public TO beitie_app, beitie_backup;

-- 已存在的表与序列：运行账号只读
GRANT SELECT ON ALL TABLES IN SCHEMA public TO beitie_app;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO beitie_app;

-- 迁移新建的表/序列也自动只读；必须在建表前设置
ALTER DEFAULT PRIVILEGES FOR ROLE beitie_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO beitie_app;
ALTER DEFAULT PRIVILEGES FOR ROLE beitie_owner IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO beitie_app;

-- 会话级兜底：运行与备份账号默认只读事务
ALTER ROLE beitie_app SET default_transaction_read_only = on;
ALTER ROLE beitie_backup SET default_transaction_read_only = on;

-- PostgreSQL 16 预定义角色：备份账号读取所有表/视图/序列，无需逐表授权
GRANT pg_read_all_data TO beitie_backup;
```

`\password` 在 psql 内静默输入新密码（不回显），密码只以 SCRAM 哈希存入服务端；psql 历史文件只记录 `\password <角色名>` 这一行，不含密码。**不要**改用 `CREATE ROLE ... PASSWORD '…'` 或 `ALTER ROLE ... PASSWORD '…'`，明文 SQL 会写进 psql 历史。若希望 psql 完全不写历史，可在会话开始执行 `\set HISTFILE /dev/null`。

### 3.1 连接信息与 .pgpass

把三个账号的连接信息写入仓库之外的 `.pgpass`（属主 `beitie`、权限 600）。下面的脚本用 `read -s` 在终端静默输入密码并直接写入文件，随后迁移、备份与手工 `psql` 都通过 `PGPASSFILE` 读取密码；密码值不会出现在命令行参数、shell 历史、heredoc 或日志中：

```bash
sudo install -d -m 700 -o beitie -g beitie /var/lib/beitiezhijian
# 密码在终端静默输入；命令文本仍会进入 shell 历史，但密码值不会
sudo -u beitie bash -c '
umask 077
read -rsp "beitie_owner 密码: " owner_pw; echo
read -rsp "beitie_app 密码: " app_pw; echo
read -rsp "beitie_backup 密码: " backup_pw; echo
printf "%s\n" \
  "127.0.0.1:5432:beitiezhijian:beitie_owner:${owner_pw}" \
  "127.0.0.1:5432:beitiezhijian_restore:beitie_owner:${owner_pw}" \
  "127.0.0.1:5432:beitiezhijian:beitie_app:${app_pw}" \
  "127.0.0.1:5432:beitiezhijian:beitie_backup:${backup_pw}" \
  > /var/lib/beitiezhijian/.pgpass
unset owner_pw app_pw backup_pw
'
sudo chmod 600 /var/lib/beitiezhijian/.pgpass
```

安全说明：

- `.pgpass` 同时包含恢复库 `beitiezhijian_restore` 的 owner 条目，9.2 节的恢复演练才能非交互执行；恢复完成后可删除该临时库，但保留该行不影响其他库。
- `read -s` 只保证密码值不回显；包含 `read` 和文件路径的命令文本仍会进入 shell 历史。共享终端或高安全环境请先执行 `set +o history`，完成后再 `set -o history`；psql 侧可先执行 `\set HISTFILE /dev/null`。
- 安全权衡：当前把 `.pgpass` 放在运行 API 的 `beitie` 用户下，减少内测部署的用户数量；这也意味着 API 进程一旦被攻破，攻击者可以读取 owner/backup 密码。公开上线前建议新建独立的 `beitie-deploy` 用户运行迁移、备份与 `.pgpass`，API 仍以 `beitie` 运行；内测阶段至少保持 `.pgpass` 600、目录 700，并记录该风险。

`.pgpass` 每行格式为 `host:port:database:user:password`；在提示符下输入时，密码中的 `:` 与 `\` 需写成 `\:` 与 `\\`（这是 `.pgpass` 的文件格式转义；最省事仍是生成只含字母数字的强密码）。该文件必须放在仓库之外，不能提交。

说明：

- `ALTER DEFAULT PRIVILEGES` 只影响设置之后由 `beitie_owner` 创建的对象；由于在迁移前设置，后续迁移建表会自动覆盖。
- `pg_read_all_data` 会让 `beitie_backup` 自动读取之后新建的表，不需要再维护逐表授权。
- PostgreSQL 16 默认允许 `127.0.0.1` 的密码登录（`scram-sha-256`），无需改 `pg_hba.conf`；不要把 5432 暴露到公网。
- 迁移完成后可验证运行账号确实只读（密码由 `.pgpass` 提供，不在 argv 中）：

```bash
sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  psql -h 127.0.0.1 -U beitie_app -d beitiezhijian -c "SELECT count(*) FROM works;"
sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  psql -h 127.0.0.1 -U beitie_app -d beitiezhijian -c "CREATE TABLE should_fail(id int);"
# 预期：ERROR: cannot execute CREATE TABLE in a read-only transaction
```

## 4. 后端依赖与 .env

按生产锁文件安装（Linux、Python 3.12，只含运行依赖）：

```bash
sudo -u beitie python3.12 -m venv /srv/beitiezhijian/backend/.venv
sudo -u beitie /srv/beitiezhijian/backend/.venv/bin/pip install --upgrade pip
sudo -u beitie /srv/beitiezhijian/backend/.venv/bin/pip install \
  -r /srv/beitiezhijian/backend/requirements-prod-lock.txt
```

不要在生产安装 `requirements-lock.txt`：那是开发环境（Windows、Python 3.13）含 pytest/httpx 的精确版本。

创建 `backend/.env`：

```bash
# 密码在终端静默输入；脚本用 jq 自动做 URL percent-encode 后写入 .env
sudo -u beitie bash -c '
umask 077
read -rsp "beitie_app 密码: " app_pw; echo
encoded=$(printf "%s" "$app_pw" | jq -sRr @uri)
unset app_pw
printf "%s\n" \
  "DATABASE_URL=postgresql+psycopg://beitie_app:${encoded}@127.0.0.1:5432/beitiezhijian" \
  "API_DOCS_ENABLED=false" \
  "DB_STATEMENT_TIMEOUT_MS=5000" \
  "# 不要设置 FRONTEND_DIST：生产由 Nginx 托管前端" \
  > /srv/beitiezhijian/backend/.env
unset encoded
'
sudo chmod 600 /srv/beitiezhijian/backend/.env
```

注意：

- 如果从 `.env.example` 复制，务必删除或注释其中的 `FRONTEND_DIST=../frontend/dist`。
- 密码含 `@`、`:`、`/`、`?`、`#`、`%` 等字符时必须 percent-encode；上面的脚本用 `jq -sRr @uri` 自动处理，提示符下输入原始密码即可。最省事仍是生成只含字母数字的强密码。
- `CORS_ORIGINS` 不需要设置：Nginx 同源反代，浏览器不跨域。
- 2 个 worker ×（`DB_POOL_SIZE` 5 + `DB_MAX_OVERFLOW` 10）最多 30 条连接；若 PostgreSQL `max_connections` 较小，相应调低。

## 5. 执行数据库迁移

**先按第 9 节做备份**，再迁移。迁移必须使用 `beitie_owner`；应用 `.env` 里的只读账号不能建表。

Alembic 会读取 `backend/.env`，但 shell 导出的 `DATABASE_URL` 优先。以下命令在临时环境变量中把账号覆盖为 owner，`DATABASE_URL` 不含密码，密码由第 3.1 节的 `PGPASSFILE` 提供，不修改 `.env`，也不会进入 argv 或 shell 历史：

```bash
cd /srv/beitiezhijian/backend
sudo -u beitie env \
  PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  DATABASE_URL="postgresql+psycopg://beitie_owner@127.0.0.1:5432/beitiezhijian" \
  /srv/beitiezhijian/backend/.venv/bin/python -m alembic upgrade head
```

执行后确认版本：

```bash
cd /srv/beitiezhijian/backend
sudo -u beitie env \
  PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  DATABASE_URL="postgresql+psycopg://beitie_owner@127.0.0.1:5432/beitiezhijian" \
  /srv/beitiezhijian/backend/.venv/bin/python -m alembic current
```

**不要**把 `.env` 改成 owner 账号来跑迁移后忘记改回；应用进程必须始终使用只读账号。

## 6. 安装 systemd 服务

```bash
sudo cp /srv/beitiezhijian/deploy/systemd/beitiezhijian.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now beitiezhijian
systemctl status beitiezhijian --no-pager
journalctl -u beitiezhijian -n 100 --no-pager
```

本机验证：

```bash
curl -fsS http://127.0.0.1:8000/api/health
# 预期 {"status":"ok","database":"ok"}
```

排障：

- `journalctl -u beitiezhijian -e` 查看启动错误；
- 常见原因：`.env` 权限或路径不对、`DATABASE_URL` 密码未编码、venv 缺包、8000 端口被占用（`ss -lntp | grep 8000`）；
- 服务单元启用 `ProtectSystem=strict` 且不开放任何可写路径；`PYTHONDONTWRITEBYTECODE=1` 阻止 Python 写 `__pycache__`，日志走 journald，不落盘。

## 7. 安装 Nginx 与 TLS

> **备案前提（腾讯云大陆服务器，2026-12-10 实测）**：ICP 备案通过前，腾讯云会拦截未备案域名的 80 与 443 网页访问，HTTP-01 校验无法完成；此时**不要执行 7.1 的证书签发**。安全组可以提前放行 443——放行后若无进程监听，外网表现为 `Connection refused`，属正常。详细实测与结论见第 14 节。

复制配置并替换域名：

```bash
sudo cp /srv/beitiezhijian/deploy/nginx/beitiezhijian.conf /etc/nginx/sites-available/
sudo sed -i 's/beitie\.example\.com/你的域名/g' /etc/nginx/sites-available/beitiezhijian.conf
sudo rm -f /etc/nginx/sites-enabled/default
```

### 7.1 首次签发证书

完整配置引用了尚不存在的证书，直接启用会导致 `nginx -t` 失败。先用只监听 80 端口的临时站点完成 webroot 校验：

```bash
sudo mkdir -p /var/www/certbot
sudo tee /etc/nginx/sites-available/beitiezhijian-bootstrap.conf >/dev/null <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name 你的域名;
    root /var/www/certbot;
    location /.well-known/acme-challenge/ { try_files $uri =404; }
}
EOF
sudo ln -sf /etc/nginx/sites-available/beitiezhijian-bootstrap.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

sudo certbot certonly --webroot -w /var/www/certbot -d 你的域名 \
  --email 你的邮箱 --agree-tos --no-eff-email
```

### 7.2 启用完整配置

```bash
sudo rm -f /etc/nginx/sites-enabled/beitiezhijian-bootstrap.conf
sudo ln -sf /etc/nginx/sites-available/beitiezhijian.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot renew --dry-run
```

证书自动续期由 certbot 的 systemd timer 负责；续期使用 webroot，端口 80 的 ACME location 已保留，因此续期时 Nginx 不需要停机。`renew --dry-run` 必须成功。

AppArmor：Ubuntu 自带 Nginx profile 允许读取 `/var/www`，所以静态根 `/var/www/beitiezhijian/dist` 不需要额外规则。若改用其他目录（例如 `/srv`），需在 `/etc/apparmor.d/local/usr.sbin.nginx` 增加读取规则并重载 profile，否则 Nginx 会返回 403；可用 `journalctl -k | grep -i 'apparmor.*DENIED'` 确认是否被拒绝。

防火墙与监听检查。**执行 `ufw enable` 前先保持当前 SSH 会话不要关闭**，并确认 SSH 规则已经生效，否则可能把自己锁在服务器外：

```bash
sudo ufw status
# 若 OpenSSH 尚未放行（SSH 使用非 22 端口时换成实际端口，如 sudo ufw allow 2222/tcp）：
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status verbose
ss -lntp | grep -E ':80|:443|:8000|:5432'
# 预期：80/443 监听公网（IPv4 与 IPv6）；8000/5432 只监听 127.0.0.1
```

日志：

```bash
sudo tail -f /var/log/nginx/access.log /var/log/nginx/error.log
```

## 8. 健康检查与冒烟验证

```bash
# 后端进程本身
curl -fsS http://127.0.0.1:8000/api/health

# 经 Nginx 的完整链路：必须解析 JSON，不能只看 HTTP 200
curl -fsS https://你的域名/api/health | jq -e '.status == "ok" and .database == "ok"'
```

**HTTP 200 不代表数据库可用**：数据库不可达时 `/api/health` 仍返回 200，只是 `database` 变成 `unreachable`。部署脚本与监控必须断言 `database == "ok"`（如上）。

冒烟命令：

```bash
# SPA 入口与深链接回退
curl -fsSI https://你的域名/ | head -n 5
curl -fsS https://你的域名/works | head -n 3

# API 代理保留 /api 前缀；带 page 参数时返回 {items,total,page,limit} 信封
# （不带 page 时返回裸数组，不能断言 .items）。只校验信封形状，避免空库误报。
curl -fsS 'https://你的域名/api/works?page=1&limit=1' | jq -e 'has("items") and has("total")'

# 裸 /api 应 308 跳转到 /api/（nginx 会把相对 Location 补成绝对地址）
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://你的域名/api
# 预期：308 https://你的域名/api/

# OpenAPI schema 由 Nginx 单独反代（API 文档关闭时仍可访问，见第 11 节）
curl -fsS https://你的域名/openapi.json | jq -e '.openapi'

# 带哈希的静态资源应长期缓存
ASSET=$(curl -fsS https://你的域名/ | grep -o '/assets/[^"]*\.js' | head -n 1)
curl -fsSI "https://你的域名${ASSET}" | grep -i 'cache-control'
# 预期包含 public, max-age=31536000, immutable
```

## 9. 备份与恢复演练

备份使用 `beitie_backup`（只有 `pg_read_all_data` 与只读事务），恢复使用 `beitie_owner`。连接信息见第 3.1 节的 `/var/lib/beitiezhijian/.pgpass`；命令只传 `PGPASSFILE` 路径，密码不会进入 argv、shell 历史或日志。备份目录 `/var/backups/beitiezhijian` 在仓库之外，属主 `beitie`、权限 0700（第 1 节已创建）。

### 9.1 备份

```bash
sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  pg_dump -h 127.0.0.1 -U beitie_backup -Fc -d beitiezhijian \
  -f /var/backups/beitiezhijian/beitiezhijian-$(date +%F-%H%M).dump
```

- 每次迁移前必须先做一次 dump，并确认文件大小非零。
- 建议用 cron 或 systemd timer 每日备份、保留 7–14 天，并定期复制到另一台机器或对象存储；只有本机一份不算备份。
- 备份目录不在 git clone 内，`git clean -fdx` 或重新 clone 都不会误删 dump。

### 9.2 恢复演练（临时库，不影响生产）

```bash
sudo -u postgres createdb -O beitie_owner beitiezhijian_restore
sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  pg_restore -h 127.0.0.1 -U beitie_owner -d beitiezhijian_restore \
  --no-owner /var/backups/beitiezhijian/<备份文件>.dump
sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  psql -h 127.0.0.1 -U beitie_owner -d beitiezhijian_restore \
  -c "SELECT count(*) FROM works;"
sudo -u postgres dropdb beitiezhijian_restore
```

建议首次上线前完成一次演练并记录行数，之后每月抽查一次。

### 9.3 生产恢复（需要停机）

```bash
sudo systemctl stop beitiezhijian
sudo -u postgres dropdb beitiezhijian
sudo -u postgres createdb -O beitie_owner beitiezhijian
sudo -u beitie env PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  pg_restore -h 127.0.0.1 -U beitie_owner -d beitiezhijian \
  --no-owner /var/backups/beitiezhijian/<备份文件>.dump
# 恢复后补齐运行角色的只读授权与默认权限（若 ACL 未随 dump 恢复）
sudo -u postgres psql -d beitiezhijian <<'SQL'
GRANT SELECT ON ALL TABLES IN SCHEMA public TO beitie_app;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO beitie_app;
ALTER DEFAULT PRIVILEGES FOR ROLE beitie_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO beitie_app;
ALTER DEFAULT PRIVILEGES FOR ROLE beitie_owner IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO beitie_app;
SQL
sudo systemctl start beitiezhijian
curl -fsS https://你的域名/api/health | jq -e '.database == "ok"'
```

### 9.4 迁移回滚说明

```bash
cd /srv/beitiezhijian/backend

# 查看当前版本与历史
sudo -u beitie env \
  PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  DATABASE_URL="postgresql+psycopg://beitie_owner@127.0.0.1:5432/beitiezhijian" \
  /srv/beitiezhijian/backend/.venv/bin/python -m alembic current
sudo -u beitie env \
  PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  DATABASE_URL="postgresql+psycopg://beitie_owner@127.0.0.1:5432/beitiezhijian" \
  /srv/beitiezhijian/backend/.venv/bin/python -m alembic history

# 仅当该 revision 的 downgrade 明确安全且已验证时才执行：
sudo -u beitie env \
  PGPASSFILE=/var/lib/beitiezhijian/.pgpass \
  DATABASE_URL="postgresql+psycopg://beitie_owner@127.0.0.1:5432/beitiezhijian" \
  /srv/beitiezhijian/backend/.venv/bin/python -m alembic downgrade -1
```

本仓库的 downgrade 路径没有用真实数据验证过（见 README「已知限制」）。生产数据优先采用「停服务 → 恢复迁移前 dump」，不要对已有数据的库盲目执行 downgrade。

## 10. 内测验收清单

| 检查项 | 方法 | 通过标准 |
| --- | --- | --- |
| 深链接 | 直接打开并刷新 `/works/<id>`、`/persons/<id>`、`/notes/<id>` | 返回 SPA 页面，不是 Nginx 404 |
| `/api` 代理 | `curl -fsS https://域名/api/health`、`curl -fsS 'https://域名/api/works?page=1&limit=1' \| jq -e 'has("items") and has("total")'` | JSON 正常，返回分页信封，`/api` 前缀未被剥掉（空库也通过） |
| 静态缓存 | 检查带哈希 JS 与 `/index.html` 响应头 | assets 含 `public, max-age=31536000, immutable`；index 为 `no-cache` |
| 移动端 390px | DevTools 390×844 浏览首页、访碑、作品、编年、笔记 | 无横向滚动，导航与筛选可用 |
| 笔记空状态 | 无公开笔记的库或未来日期笔记 | 列表显示明确空状态；私有/草稿详情返回 404 |
| 地图无 Key 回退 | 不设 `VITE_TIANDITU_KEY` 构建后打开访碑 | 地点列表可用，有回退提示，无阻塞错误 |
| 地图有 Key | 构建时设置 Key，打开访碑 | 瓦片加载正常，域名白名单与配额生效 |
| 文档页关闭 | `curl -o /dev/null -w '%{http_code}' https://域名/api/docs` | `404`（`API_DOCS_ENABLED=false`） |
| 健康检查 | 解析 `/api/health` JSON | `status == "ok"` 且 `database == "ok"` |
| 备份 | 检查最新 dump 并做一次恢复演练 | 文件非空，临时库可查询；dump 由 `beitie_backup` 生成 |

## 11. 已知限制

- **3 Mbps 与字体体积**：`@fontsource/noto-serif-sc` 与 `lxgw-wenkai-webfont` 会进入构建产物，首屏可能较慢；目前未做子集化、按需加载或系统字体回退。内测时用 DevTools 网络限速记录首屏体积，再决定优化方案，不要提前预加载全部字体。
- **笔记公开状态**：只有 `visibility='public'`、`state='reviewed'`、`published_at <= CURRENT_DATE` 同时成立的笔记才会出现在列表与详情；私有、草稿、未来日期统一返回 404。没有公开笔记时页面显示空状态，不是故障。
- **媒体公开状态**：`frontend/src/config/media.ts` 的 `APPROVED_MEDIA_IDS` 默认为空，图片不会渲染——这是 T49 的逐图版权审核白名单，不是部署开关。只有把 `media.id` 加入白名单、`rights_evidence` 非空且地址为 https 或同源路径并重新构建后，图片才会显示。媒体表没有公开字段；外链图片的可用性、防盗链与许可由内容维护者负责。
- **`VITE_TIANDITU_KEY` 是构建时变量**：必须在 `npm run build` 前设置（`.env.local` 或环境变量），部署后修改服务器环境变量无效，需要重新构建。Key 应绑定域名并限制配额；无 Key 时地图降级为列表。
- **API 文档**：`API_DOCS_ENABLED=false` 会关闭 `/api/docs`，但应用没有设置 `openapi_url=None`，`/openapi.json` 仍由 FastAPI 提供。Nginx 配置已为 `location = /openapi.json` 增加反代，使文档中给出的 schema 地址可用；如果 schema 不应公开，删除该 location 并显式 `return 404`（或修改应用设置 `openapi_url=None`）。Swagger UI 开启时会从 jsdelivr CDN 加载资源，访问不了 CDN 时文档页不可用，不影响 API。
- **`FRONTEND_DIST`**：只适合单进程本地预览，没有 SPA 回退，深链接会 404；生产必须由 Nginx 托管，`backend/.env` 不要设置该变量。
- **TLS/HSTS**：证书使用 Let's Encrypt webroot 续期；HSTS 在 Nginx 配置中默认注释，确认续期与全站 HTTPS 正常后再启用。**大陆服务器在 ICP 备案通过前，腾讯云会拦截未备案域名的 80/443，不能提前签发证书或启用 HTTPS**；实测见第 14 节。
- **未包含**：CI、监控/告警、Nginx 限流、严格 CSP。只读公开站可先用内测，但建议上线后补齐。

## 12. 回滚

回滚顺序：先停后端（避免新代码写旧库）→ 必要时恢复数据库 → 切换代码与静态产物 → 启动并验证。

### 12.1 前端

```bash
sudo mv /var/www/beitiezhijian/dist /var/www/beitiezhijian/dist.failed
sudo mv /var/www/beitiezhijian/dist.prev /var/www/beitiezhijian/dist
sudo systemctl reload nginx
```

`index.html` 为 `no-cache`，浏览器下一次请求会拿到旧入口；旧构建的带哈希资源仍在恢复后的目录中。

### 12.2 后端

```bash
sudo systemctl stop beitiezhijian
sudo -u beitie git -C /srv/beitiezhijian fetch --tags
sudo -u beitie git -C /srv/beitiezhijian checkout <上一个发布标签>
sudo -u beitie /srv/beitiezhijian/backend/.venv/bin/pip install \
  -r /srv/beitiezhijian/backend/requirements-prod-lock.txt
sudo systemctl start beitiezhijian
systemctl status beitiezhijian --no-pager
```

若上一个版本的 `requirements-prod-lock.txt` 不同，checkout 后安装的是该版本锁文件，符合预期。

### 12.3 数据库

- 若本次迁移与旧代码兼容（只增表/增列），代码回滚通常不需要回滚数据库。
- 若迁移不兼容，停止后端并恢复迁移前的 dump（见 9.3）；不要在旧代码上保留新结构运行，除非已确认兼容。
- 回滚后重新验证：`/api/health` 的 `database == "ok"`、一个作品详情深链接、笔记页与访碑页。

保留失败版本、dump 与回滚记录至少一个内测周期，写清回滚原因与验证结果。

## 13. 日常更新流程（速查）

前端已接入 [GitHub Actions](../.github/workflows/ci.yml)。PR 和 `main` 会运行前端检查和带合成语料的 PostgreSQL 16 回归。流水线启用后，`main` 的两组检查通过才会发布前端。首次接入或更换服务器时按 [前端自动发布接入](#131-前端自动发布接入)操作。

1. 构建机：`nvm use 26 && cd frontend && npm ci && npm run build`，上传并切换 `/var/www/beitiezhijian/dist`（保留 `dist.prev`）。
2. 服务器：`sudo -u beitie git -C /srv/beitiezhijian pull`。
3. 如 `requirements-prod-lock.txt` 有变化：重新安装依赖。
4. 迁移前用 `beitie_backup` 执行 `pg_dump`（见 9.1），然后按第 5 节以 owner 账号执行 `alembic upgrade head`。
5. `sudo systemctl restart beitiezhijian`，执行健康检查与深链接冒烟。
6. 如仅前端变化，无需重启后端，`systemctl reload nginx` 即可（静态文件已替换）。

### 13.1 前端自动发布接入

1. 在服务器创建专用系统账号 `beitie-frontend`，只允许专用 SSH 公钥登录。在其 `authorized_keys` 中使用 `restrict`，不给该账号 sudo 或数据库权限。将 `deploy/frontend-release.sh` 安装为 root 所有、权限 `0755` 的 `/usr/local/bin/beitie-frontend-release`。
2. 创建 `/var/www/beitiezhijian/frontend-releases`，目录归发布账号所有。把当前 `dist` 的内容复制到其 `baseline` 子目录，将 `current` 软链接指向 `baseline`。把实际站点的 Nginx 静态根切到 `/var/www/beitiezhijian/frontend-releases/current`，用 `nginx -t` 和 reload 验证，保留原来的 `dist` 作为接入前备份。证书和 API 反代配置沿用现有站点。
3. 在 GitHub 创建 `production-frontend` 环境，并限制为 `main` 分支。添加环境 Secrets `FRONTEND_DEPLOY_HOST`、`FRONTEND_DEPLOY_KEY`、`FRONTEND_DEPLOY_KNOWN_HOSTS`、`FRONTEND_SMOKE_HOST`。非默认 SSH 端口另设 `FRONTEND_DEPLOY_PORT`。地图使用可选的 `VITE_TIANDITU_KEY` 环境 Secret。用现有可信 SSH 连接核对服务器主机公钥后再填写 `known_hosts`。
4. 在 Actions 的 `CI and frontend deployment` 中选择 `main` 并勾选 `verify_only`。这会验证 SSH、上传、当前静态入口、线上 API 契约和数据库健康。验证成功后，在仓库级 Actions Variables 设置 `FRONTEND_CD_ENABLED=true`。

发布产物用提交 SHA、运行 ID 和重试次数标识。服务端先验证数据库健康和 API 契约，再一次性切换 `current` 软链接，切换时无需重载 Nginx。发布脚本检查 `revision.txt` 和作品深链接，探测失败会恢复原链接。手动回滚可运行 `sudo -u beitie-frontend /usr/local/bin/beitie-frontend-release rollback`。需要临时手动发布前端时，应先停用自动发布。启用后的 Nginx 读取 `frontend-releases/current`，旧 `dist` 目录仅供接入前版本恢复。

上传时，rsync 以任务开始时的线上发布目录为比对基准，按内容校验。相同文件直接在服务器内复制到新的发布目录，新增或有变化的文件通过 SSH 传输。Actions 日志里的 `Literal data` 显示实际发送的文件内容大小；首次上传或大批静态资源发生变化时，传输仍可能接近全量。

后端发布、数据库迁移和数据库备份继续走本节人工流程。若新前端的 OpenAPI 快照与线上契约不同，应先按第 5 节及本节完成后端发布，再以取消勾选 `verify_only` 的方式从 `main` 手动重跑前端发布。

## 14. 备案前 HTTPS 拦截实测（腾讯云，2026-12-10）

前提：服务器位于腾讯云大陆地域（轻量应用服务器，北京），域名已解析但 ICP 备案尚在审核中。本节回答“备案未通过时能否先上 HTTPS”，结论是**不能**。

### 14.1 测试方法

- **HTTP/80**：直接从公网请求域名，观察状态码与跳转地址。
- **443 TCP**：用 `check-host.net` 的 TCP 检查，从海外多个节点连接 `域名:443`，确认传输层是否可达。
- **443 TLS/HTTPS**：用 `check-host.net` 的 HTTP 检查访问 `https://域名/`，并在一台海外代理出口上用 `curl` 复测；同时在服务器上临时启动自签名 443 监听作为对照组。
- **同机房回环**：在服务器上用 `curl --resolve 域名:443:服务器公网IP https://域名/` 访问自己的公网 IP，区分“服务器自身可用”与“外网可用”。

### 14.2 实测结果

| 检查 | 结果 |
| --- | --- |
| HTTP/80 | `302` 到 `https://dnspod.qcloud.com/static/webblock.html?d=<域名>` |
| 443 TCP（海外 4 节点） | 均能建立 TCP 连接（香港、以色列、瑞典、乌克兰，约 0.3–0.6 s） |
| 443 TLS/HTTPS（海外检测节点） | `Connection reset by peer`（奥地利、西班牙） |
| 443 TLS（海外代理出口） | `OpenSSL SSL_connect: SSL_ERROR_SYSCALL` |
| 同机房回环（临时自签名监听） | 稳定 `200`；这只是腾讯云内部回环，不代表外网可用 |

结论：

1. 腾讯云按 SNI 拦截未备案域名的 443 HTTPS：TCP 能连通，但 TLS/HTTP 请求被重置。
2. 因此即使通过 DNS-01 或 TLS-ALPN-01 成功签发证书，外网仍无法访问 HTTPS；HTTP-01 依赖 80 端口，同样不可用。**备案通过前不要尝试任何证书签发方式。**
3. 备案期间只能用 `http://服务器IP` 做内测；备案通过后再执行 7.1/7.2。
4. 安全组可以提前放行 443；没有监听时外网显示 `Connection refused` 是正常现象。

### 14.3 复现与清理

```bash
# HTTP/80
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' http://你的域名/

# 443 TCP/TLS（<服务器IP> 换成域名解析到的公网 IP）
openssl s_client -connect <服务器IP>:443 -servername 你的域名 </dev/null

# 海外视角：check-host.net 的 TCP / HTTP 检查
# https://check-host.net/check-tcp?host=<域名>:443
# https://check-host.net/check-http?host=https://<域名>/
```

如为诊断临时启动自签名 443 监听：

```bash
sudo install -d -m 700 /etc/nginx/sni-test
sudo openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
  -keyout /etc/nginx/sni-test/key.pem -out /etc/nginx/sni-test/cert.pem \
  -subj "/CN=你的域名" \
  -addext "subjectAltName=DNS:你的域名,DNS:www.你的域名"
# 在 Nginx 中临时增加 listen 443 ssl 的 server 块，nginx -t && systemctl reload nginx
```

测试完必须删除临时 server 块与证书，并 `nginx -t && systemctl reload nginx`。`reload` 后旧 worker 可能短暂保留 443 监听；确认 `ss -lntp | grep ':443'` 无输出，必要时 `systemctl restart nginx`。不要在 443 上长期保留自签名或无证书服务。
