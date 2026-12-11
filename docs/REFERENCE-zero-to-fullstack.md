# 零到全栈课程：技术实现对照与借鉴清单

> 记录日期：2026-12-10
> 参考课程：李勃《零到全栈》<https://xn--ygr25xpohxwz.com/zero-to-fullstack/>
> 配套代码：<https://github.com/joylibo/zero-to-tech>、<https://github.com/joylibo/zero-to-tech-demos>
> 用途：把课程的技术实现拆开，与本项目逐层对照，给出「可借鉴 / 可复刻 / 不应照搬」的结论。
> 许可说明：课程仓库未声明开源许可证。本文只提炼思路与配置模式，不复制课程源码；如需复用代码，应先联系作者取得授权。

## 1. 课程全貌

课程计划 8 个模块；截至 2026-12-10，站点已发布模块 1–7 共 35 节，模块 8「结课」尚未列入 sitemap。目标项目是「文字实验室」：个人主页 + 中文文本分析（拼音、情绪分），带后端 API、数据库、域名和 HTTPS 的完整上线闭环。

| 模块 | 主题 | 关键内容 |
| --- | --- | --- |
| 1 | 建立学习起点 | 为什么学全栈、课程安排、开发环境准备 |
| 2 | 最小技术地图 | 终端/Linux、浏览器/域名/DNS/端口/服务器、云服务器与首个静态页 |
| 3 | 第一个前端结果 | HTML/CSS/JS 拆分、Git 本地与远程仓库、Pull/Push |
| 4 | 现代前端工程 | Node/npm、Vite、React 组件与状态、URL 路由、Next.js 静态导出、预渲染、大模型 API |
| 5 | API 与后端 | FastAPI、Pydantic、HTTP 状态码、curl、CORS、前后端联调 |
| 6 | 数据持久化 | 文件、JSON/UTC、第三方库、SQL/事务、SQLite→PostgreSQL、ORM/分层、Cookie 会话 |
| 7 | 上线闭环 | `.env`/venv、systemd/反向代理、域名/HTTPS/ICP、访问日志/埋点/robots/444、PostgreSQL 迁移、GitHub Actions CI/CD |
| 8 | 结课 | 技术地图、技术选型、剩余复杂度（尚未发布） |

课程的技术栈：

- 前端：Next.js 15（`output: 'export'` 静态导出）+ React 19；
- 后端：FastAPI + Uvicorn + Pydantic；
- 数据库：SQLite（教学阶段）→ PostgreSQL 16 + `psycopg`（手写 SQL）；
- 部署：Nginx 静态文件 + `/api/` 反向代理、systemd、certbot、GitHub Actions；
- 教学法：先做出完整结果，再解释概念；AI 作为实现杠杆；目标是「能把产品做出来的人」，不是背定义的程序员。

## 2. 技术栈对照

| 层 | 课程实现 | 碑帖之间现状 | 结论 |
| --- | --- | --- | --- |
| 前端框架 | Next.js 15 静态导出 + React 19 | React 19 + TypeScript + Vite 7 + React Router + TanStack Query | 本项目已更工程化；不迁移 Next.js，只借鉴预渲染/SEO 思路 |
| 样式 | 手写 CSS、按页面拆分 | Tailwind + 设计令牌 + 组件库 | 保持现状 |
| 后端 | FastAPI + Pydantic + Uvicorn | FastAPI 0.166 + Pydantic 2 + SQLAlchemy 2.1 | 本项目更完整 |
| 数据访问 | `psycopg` 手写 SQL + `migrate.py` | SQLAlchemy + Alembic 迁移 | 本项目更强，不回头改手写 SQL |
| 数据库 | PostgreSQL 16；单账号；无备份流程 | PostgreSQL 16；owner/app/backup 三角色；只读运行账号；每日备份 + 恢复演练 | 本项目明显更强 |
| 会话/状态 | Cookie `session_id` + 服务端历史 | 无用户状态（公开只读数据） | 不适用；不要为了「课程完整」加登录 |
| 部署 | Nginx + systemd + 安全组 22/80/443 | Nginx + systemd + UFW + 腾讯云安全组 + 部署手册 | 本项目更强 |
| HTTPS | certbot（snap）`--nginx`，ICP 备案为前提 | certbot（apt）webroot 已准备，备案后签发 | 等价；保留本项目 webroot 方案 |
| 运维可观测性 | 独立 access log、日志分析、robots、444、gzip、缓存、GA/GoAccess | 已有 gzip/缓存/安全头；缺独立日志、robots、444、埋点 | **有真实缺口，值得借鉴** |
| CI/CD | GitHub Actions：构建 + SSH + rsync 发布 | 无 CI/CD，本地 rsync 手工发布 | **最大缺口，值得借鉴** |
| 测试 | 课程仓库无测试；CI 只检查构建产物 | 前端 Vitest + 后端 pytest，含数据库契约测试 | 本项目更强；CI 必须把测试跑起来 |
| 备份/恢复 | 课程未覆盖 | systemd timer、pg_dump、恢复演练、回滚章节 | 本项目更强 |
| 静态化/SEO | Next.js 预渲染真实 HTML；课程未讲 sitemap/metadata | Vite SPA，详情页对爬虫是空壳 | **有真实缺口，值得借鉴** |

一句话结论：课程是「从零到上线」的最小闭环，适合建立全局观；本项目在数据治理、权限、迁移、测试、备份上已经超过课程。真正应该借鉴的不是它的技术选型，而是它把**上线后的可观测性、静态化与自动化发布**讲成了闭环。

## 3. 逐模块借鉴结论

| 模块 | 课程内容 | 对本项目 | 决策 |
| --- | --- | --- | --- |
| 1 | 学习路线、环境准备 | 已具备 | 跳过 |
| 2 | Linux/网络/云服务器 | 已具备 | 跳过 |
| 3 | HTML/CSS/JS、Git | 已具备且更规范 | 跳过 |
| 4.1–4.4 | Node/npm、Vite、React、数据驱动、URL 路由 | 前端已更成熟 | 跳过 |
| 4.5 | Next.js 静态导出与预渲染 | 预渲染/SEO 思路值得借鉴，框架不换 | **部分借鉴** |
| 4.6 | 调用大模型 API | 本项目无此需求 | 跳过 |
| 5.1–5.5 | FastAPI、Pydantic、CORS、前后端联调 | 已实现同源反代，不需要 CORS | 跳过 |
| 6.1–6.5 | 文件/JSON/SQL/事务/ORM 分层 | 本项目已用 SQLAlchemy + Alembic | 跳过 |
| 6.6 | Cookie 会话、`session_id` | 本项目是公开只读站，无用户会话 | **不适用** |
| 7.1–7.2 | `.env`/venv、nohup→systemd、反向代理、端口收敛 | 已实现且更严格 | 跳过 |
| 7.3 | 域名、DNS、Nginx、HTTPS、ICP | 已按同一结论处理；备案前不可用 | 跳过 |
| 7.4 | 访问日志、日志分析、robots、444、gzip、缓存、埋点 | 有真实缺口 | **采用** |
| 7.5 | SQLite→PostgreSQL 迁移 | 已直接使用 PostgreSQL + Alembic；迁移安全性清单可参考 | 跳过（借鉴清单） |
| 7.6 | GitHub Actions CI/CD | 有真实缺口 | **采用（改造）** |

## 4. 值得借鉴的实践

### 4.1 P0：GitHub Actions CI/CD（课程 7.6 的改造版）

课程的做法：

- 触发条件：push 到 `main`；
- runner：`ubuntu-24.04`，Node 24；
- 前端：`npm ci`、`npm run build`，只检查 `out/index.html` 等文件非空；
- 后端：SSH 到服务器，`git fetch`、校验触发 SHA、`git merge --ff-only`、`pip install`、`systemctl restart`，最后 `curl` 健康检查；
- 前端：`rsync --delete out/` 直接覆盖线上目录；
- 并发：`concurrency` 串行化发布，避免两次推送交错；
- 凭据：部署私钥 + `known_hosts` + `BatchMode yes`，配合 `NOPASSWD` 的 systemctl 规则。

课程没有做的（本项目必须补上）：

1. **没有跑测试**：只在构建后检查文件存在。本项目的 CI 必须运行前端 Vitest、后端 pytest、lint 和类型检查；**测试跳过不等于通过**（见 AGENTS.md §9）。
2. **没有迁移门禁**：后端发布直接重启，不检查数据库迁移。本项目的 Alembic 迁移必须单独受控，发布前先备份，且不能让只读账号执行迁移。
3. **没有回滚**：课程明确只教「修好再重跑」。本项目已有 [DEPLOY.md](DEPLOY.md) §12 的回滚流程，CI/CD 必须保留它。
4. **sudo 权限过宽**：`ubuntu ALL=(root) NOPASSWD: systemctl restart ...` 可以收窄到具体 unit 和一个发布脚本。

建议的流水线：

1. **CI（PR 与 main）**
   - 前端：Node 26、`npm ci`、`npm run lint`、`npm test`、`npm run build`（构建需要 `VITE_TIANDITU_KEY`，用 repository secret）；
   - 后端：Python 3.12、安装生产锁 + 测试依赖、启动 PostgreSQL 16 service、`alembic upgrade head`、`tests/fixtures/seed_synthetic.py`、`pytest -q`；
   - 不用 `requirements-lock.txt`：它是 Windows/Python 3.13 的开发锁，和 CI 的 Linux/Python 3.12 不匹配。建议新增一份 Linux/Python 3.12 的测试锁（如 `requirements-test-lock.txt`），或在 CI 中显式固定 `pytest`/`httpx` 版本。
2. **CD（仅 main）**
   - 前端自动发布：构建 → rsync 到 `/tmp/beitie-dist/` → 原子切换 `dist.prev` → `nginx -t && reload`；
   - 后端门禁发布：用 `workflow_dispatch` 或 GitHub Environment 手动批准；先 `pg_dump` 备份，再装生产锁、跑 `alembic upgrade head`（owner 凭据只放在受保护 secret）、`systemctl restart`、健康检查断言 `database == "ok"`；
   - 第一版可以只自动发布前端，后端保持手工，等流水线稳定后再加门禁发布。
3. **凭据与权限**
   - 专用 deploy key，不与他人密钥共用；
   - `known_hosts` 固定服务器 host key；
   - 收窄 sudoers：只允许执行发布脚本/重启本服务；
   - 不在日志中打印 secret。
4. **回滚**
   - 前端保留 `dist.prev`；
   - 后端保留发布 tag 与迁移前 dump；
   - 数据库迁移与代码回滚按 [DEPLOY.md](DEPLOY.md) §12 执行。

最小 CI 草案（完整 YAML 见附录 C）：

```yaml
jobs:
  frontend:
    steps:
      - run: npm ci
      - run: npm run lint
      - run: npm test
      - run: npm run build
  backend:
    services:
      postgres: { image: postgres:16 }
    steps:
      - run: pip install -r backend/requirements-prod-lock.txt
      - run: python -m alembic upgrade head
      - run: python tests/fixtures/seed_synthetic.py
      - run: pytest -q
```

验收标准：

- PR 上 CI 必须全绿，且后端测试无 skip（数据库测试实际运行）；
- main 发布后 `/api/health` 的 `database == "ok"`；
- 前端发布可回滚到 `dist.prev`；
- 发布失败时不会把半成品暴露到线上。

### 4.2 P0：Nginx 访问日志、robots 与恶意探测防护（课程 7.4）

课程的核心观点很准确：「一行日志是一次请求，不是一次浏览；日志是真相，统计是视图。」

值得直接采用的：

1. **独立 access log**：给本站单独一个日志文件，便于分析和轮转：
   ```nginx
   access_log /var/log/nginx/beitie.access.log;
   ```
   Ubuntu 的默认 logrotate 会覆盖 `/var/log/nginx/*.log`，新文件无需额外配置；上线后确认 `/var/log/nginx/beitie.access.log.1.gz` 会生成。
2. **robots.txt**：课程用它阻止 AI 训练爬虫。对本项目来说，这是**内容策略决定**，不是技术默认值：
   - 如果目标是最大化传播，默认允许搜索引擎，只屏蔽 `/api/`；
   - 如果明确不允许 AI 训练/抓取，再单独列出 `GPTBot`、`ClaudeBot` 等；
   - `robots.txt` 只是告示，不是门锁。
3. **444 拒绝恶意探测**：在 server 块级别关闭隐藏文件、PHP/CGI 探测和常见扫描器：
   ```nginx
   if ($uri ~ "/\.(?!well-known(?:/|$))") { return 444; }
   if ($uri ~* "\.(php|asp|aspx|jsp|cgi)$") { return 444; }
   if ($http_user_agent ~* "(libredtail|zgrab|masscan|sqlmap)") { return 444; }
   ```
   第一条必须豁免 `/.well-known/`，否则会破坏 certbot 续期；改完必须跑 `certbot renew --dry-run`。
4. **日志分析命令**：课程给了可直接复用的 awk/zcat 管道（见附录 E），适合排查 404 扫描、爬虫比例和热门路径。
5. **gzip 与静态缓存**：本项目 Nginx 已有 gzip 与 `Cache-Control: immutable`；上线后按课程的思路验证响应头，而不是只看构建成功。
6. **速率限制**（课程提到但未配置，列为 P2）：可以对 `/api/` 加 `limit_req`，但要避免误伤共享出口 IP。公开只读站优先级低于日志与 robots。

不建议直接照搬的：把 GA 作为默认埋点。见 4.4。

### 4.3 P1：SEO 与可发现性（课程 4.5 的启示）

课程的核心论点：**在浏览器里拼出来的页面，对爬虫是空壳**——直接 URL 404、首屏慢、爬虫看不到内容；Next.js 用预渲染把页面变成真实 HTML。这正是本项目 Vite SPA 的现状：`/works/lanting` 直接访问返回的是同一个 `index.html`，`<title>` 和 `<meta>` 是固定的，内容由 JS 在浏览器里请求 API 后渲染。

不建议整体迁移 Next.js：

- 框架更换会影响现有 400+ 前端测试、3D 编年、天地图适配层、路由与 URL 状态设计；
- 本项目的前端已经比课程复杂，Next.js 是课程的教学选择，不是本项目的必要选择；
- AGENTS.md 要求不擅自更换核心框架。

建议的轻量方案（按投入从低到高）：

1. **robots.txt + sitemap.xml**（低投入，先做）
   - `frontend/public/robots.txt` 会被 Vite 复制到 `dist/`；
   - sitemap 由脚本生成：读取公开的作品/人物/地点/笔记 ID，写入 `/var/www/beitiezhijian/dist/sitemap.xml`；笔记只包含公开、已校对、已发布的条目；
   - 可在部署/数据导入后运行，不要求每次数据变化都重新构建前端。
2. **详情页的静态 HTML 外壳**（中投入）
   - 在 `vite build` 后运行脚本，为 `/works/<id>`、`/persons/<id>`、`/places/<id>` 生成 `dist/.../<id>/index.html`；
   - 注入 `<title>`、`<meta name="description">`、`<link rel="canonical">`、Open Graph/Twitter 标签、JSON-LD（`CreativeWork`/`Person`/`Place`/`Organization`）；
   - `root` 与 JS 入口保持不变，React 仍会接管页面；Nginx 现有的 `try_files $uri $uri/ /index.html` 能直接服务这些目录；
   - 这样爬虫至少能拿到有意义的标题、摘要和结构化数据，而不是空壳。
3. **真正的预渲染**（高投入，按需）
   - 用 `react-dom/server`、`react-snap` 或类似方案在构建时渲染详情页正文；
   - 页面数量约 300+，会增加构建时间与依赖（可能引入无头浏览器）；只有在搜索引擎收录/分享卡片效果不足时再做。
4. **不要为了 SEO 把数据硬编码进前端**：继续以 API/数据库为唯一事实源，构建时从 API/DB 取数生成静态外壳。

验收标准：

- `curl https://你的域名/works/lanting` 能看到非空 `<title>`、description 和 JSON-LD；
- `sitemap.xml` 包含所有公开详情页，且不包含私有笔记；
- 分享卡片（微信/Telegram/搜索引擎）能显示标题与摘要。

### 4.4 P1：可观测性（课程 7.4 的延伸）

课程使用 GA + GoAccess。对本项目建议：

1. **先用 Nginx 日志 + GoAccess**：不引入第三方脚本、不写 Cookie、不改前端，符合本项目「内容优先、克制」的定位；`sudo apt install goaccess` 后可以生成 HTML 报告或终端报表。
2. **Umami 可选**：如果确实需要访客量/来源统计，自托管 Umami 比 GA 更符合隐私与可控性；但它会增加一个服务和数据库连接，4C4G 服务器上要评估内存与维护成本。
3. **GA 不作为默认**：课程用它教学没问题，但公开文化站点默认引入 GA 会带来 Cookie/隐私/合规与页面性能成本；需要时再单独决策。
4. **可用性监控**：课程没有覆盖。建议用外部定时检查 `https://你的域名/api/health`，断言 `database == "ok"`；HTTP 200 不代表数据库可用（本项目 DEPLOY.md 已强调）。

### 4.5 P2：其他可选项

- **Nginx 限流**：对 `/api/` 加 `limit_req`，防止单个 IP 刷接口；先观察日志再定 rate，避免误伤共享出口。
- **CSP**：课程未涉及；本项目 Nginx 注释说明暂不收紧（Vite 产物、天地图 SDK、内联样式）。可在稳定后用 `Content-Security-Policy-Report-Only` 收集报告，再逐步收紧。
- **HTTP/2 写法**：Nginx 1.25+ 推荐 `listen 443 ssl; http2 on;`，旧的 `listen 443 ssl http2;` 仍可用但会告警；切换 HTTPS 时顺手确认。
- **Sentry**：课程 `requirements.txt` 里有 `sentry-sdk`，但课程没有讲；本项目暂不需要，避免为「可能有」的监控引入依赖。

## 5. 不建议照搬

- `nohup` 启动后端、把 8000 端口暴露公网、用 `fastapi run` 但不设 workers；
- SQLite 作为最终数据库、手写 SQL + 手工 `migrate.py` 代替迁移工具；
- Cookie `session_id` 会话：本项目没有登录与用户私有数据，公开只读站不需要；「会话不是认证」，不要把它误当登录；
- 整体迁移 Next.js：教学框架选择，不是本项目的必要升级；
- 默认接入 GA：隐私、Cookie、性能与合规成本都要单独评估；
- 课程的 CI 只检查构建产物、不跑测试、不支持回滚；
- 宽泛的 `NOPASSWD` sudo 规则：收窄到具体脚本/unit；
- `pip freeze` 生成的混合依赖清单：本项目已有 Linux/Python 3.12 的生产锁与开发锁，继续维护两份，不要退化；
- 直接复制课程代码：仓库没有许可证声明。

## 6. 复刻路线图

| 阶段 | 时间估算 | 内容 | 验收 |
| --- | --- | --- | --- |
| 0 | 0.5 天 | 决策：AI 爬虫策略、是否要访客统计、CD 范围（只自动前端还是后端也自动） | 记录在本文或 issue |
| 1 | 1–2 天 | Nginx 独立 access log、robots、444、gzip/缓存验证；sitemap 生成 | `curl` 验证 444/robots/sitemap；`certbot renew --dry-run` 通过 |
| 2 | 2–3 天 | GitHub Actions CI（前端 + 后端 PostgreSQL service + 测试）；前端原子发布；后端门禁发布 | PR 全绿；main 发布；健康检查 `database == "ok"`；`dist.prev` 可回滚 |
| 3 | 按需 | 详情页静态外壳/JSON-LD；GoAccess 或 Umami；`limit_req`；CSP report-only | 分享卡片/搜索引擎可读；日志报表可用；无误伤 |

落地顺序建议：**先做 1（低风险、立刻可验证）→ 再做 2 的 CI → 最后做自动发布**。不要一开始就把数据库迁移放进自动发布；本项目的迁移必须保留「备份 → owner 执行 → 健康检查 → 可回滚」的人工门禁。

## 7. 参考链接

课程：

- 总目录：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/>
- 1.2 课程安排：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-1-2/>
- 4.4 数据驱动界面：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-4-4/>
- 4.5 Next.js 与预渲染：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-4-5/>
- 6.6 状态与会话：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-6-6/>
- 7.1 最朴素部署：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-7-1/>
- 7.2 systemd 与反向代理：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-7-2/>
- 7.3 HTTPS 与 ICP：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-7-3/>
- 7.4 访问日志与埋点：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-7-4/>
- 7.5 SQLite→PostgreSQL：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-7-5/>
- 7.6 CI/CD：<https://xn--ygr25xpohxwz.com/zero-to-fullstack/lessons/module-7-6/>

代码：

- 课程主项目：<https://github.com/joylibo/zero-to-tech>
- 分课 demo：<https://github.com/joylibo/zero-to-tech-demos>

本项目：

- 部署手册：[DEPLOY.md](DEPLOY.md)
- 工程原则：[../AGENTS.md](../AGENTS.md)
- Nginx 模板：[../deploy/nginx/beitiezhijian.conf](../deploy/nginx/beitiezhijian.conf)
- systemd 模板：[../deploy/systemd/beitiezhijian.service](../deploy/systemd/beitiezhijian.service)

---

## 附录 A：Nginx 片段（按需合并，不要整段覆盖）

```nginx
# 放在 server 块内
access_log /var/log/nginx/beitie.access.log;

# 恶意探测：关闭连接且不返回响应；必须豁免 ACME
if ($uri ~ "/\.(?!well-known(?:/|$))") { return 444; }
if ($uri ~* "\.(php|asp|aspx|jsp|cgi)$") { return 444; }
if ($http_user_agent ~* "(libredtail|zgrab|masscan|sqlmap)") { return 444; }
```

注意：`if` 在这里只用于 `return`，属于安全用法；修改后必须 `nginx -t`、reload，并跑一次 `certbot renew --dry-run` 确认 `/.well-known/` 未被误伤。

## 附录 B：robots.txt（放在 `frontend/public/robots.txt`）

把 `beitie.example.com` 换成实际域名：

```text
User-agent: *
Disallow: /api/

Sitemap: https://beitie.example.com/sitemap.xml
```

如果决定阻止 AI 训练爬虫，再按内容策略追加：

```text
User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /
```

## 附录 C：CI 草案（GitHub Actions）

```yaml
name: ci

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  frontend:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v6
        with: { persist-credentials: false }
      - uses: actions/setup-node@v6
        with:
          node-version: '26'
          cache: npm
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
        working-directory: frontend
      - run: npm run lint
        working-directory: frontend
      - run: npm test
        working-directory: frontend
      - run: npm run build
        working-directory: frontend
        env:
          VITE_TIANDITU_KEY: ${{ secrets.VITE_TIANDITU_KEY }}

  backend:
    runs-on: ubuntu-24.04
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: beitie_test
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    env:
      DATABASE_URL: postgresql+psycopg://postgres:postgres@127.0.0.1:5432/beitie_test
    steps:
      - uses: actions/checkout@v6
        with: { persist-credentials: false }
      - uses: actions/setup-python@v6
        with:
          python-version: '3.12'
      - run: pip install -r backend/requirements-prod-lock.txt
      - run: pip install "pytest>=8.0" "httpx>=0.27"
      - run: python -m alembic upgrade head
        working-directory: backend
      - run: python tests/fixtures/seed_synthetic.py
        working-directory: backend
      - run: pytest -q
        working-directory: backend
```

说明：

- 后端测试要真正连 PostgreSQL 并写入合成语料，避免 `test_api.py` 整组 skip；如果 CI 结果里有 skip，按 AGENTS.md 的要求处理，不能当通过。
- 生产锁只含运行依赖；测试依赖需要在 CI 里单独固定。若希望完全可复现，建议新增 Linux/Python 3.12 的测试锁文件。
- 前端构建需要 `VITE_TIANDITU_KEY`（构建时变量），用 secret；不要把 Key 写入仓库。

## 附录 D：前端原子发布草案

课程直接 `rsync --delete` 覆盖线上目录；本项目建议保留 `dist.prev`，先传临时目录，再切换：

```bash
# GitHub Actions（节选）
rsync -az --delete frontend/dist/ "ubuntu@$DEPLOY_HOST:/tmp/beitie-dist/"
ssh "ubuntu@$DEPLOY_HOST" 'sudo -n /usr/local/sbin/beitiezhijian-switch-dist'
```

服务器端脚本 `/usr/local/sbin/beitiezhijian-switch-dist`：

```sh
#!/bin/sh
set -eu
ROOT=/var/www/beitiezhijian
if [ -d "$ROOT/dist" ]; then
  rm -rf "$ROOT/dist.prev"
  mv "$ROOT/dist" "$ROOT/dist.prev"
fi
rsync -a /tmp/beitie-dist/ "$ROOT/dist/"
chown -R root:root "$ROOT/dist"
chmod -R a+rX "$ROOT/dist"
nginx -t
systemctl reload nginx
```

sudoers 收窄：

```text
ubuntu ALL=(root) NOPASSWD: /usr/local/sbin/beitiezhijian-switch-dist
```

## 附录 E：日志分析命令（课程 7.4）

```bash
# 热门路径
sudo sh -c 'zcat -f /var/log/nginx/beitie.access.log* | awk "{print \$7}" | sort | uniq -c | sort -rn | head -20'

# 独立 IP 数
sudo zcat -f /var/log/nginx/beitie.access.log* | awk '{print $1}' | sort -u | wc -l

# 爬虫/机器人 UA
sudo zcat -f /var/log/nginx/beitie.access.log* | awk -F'"' 'tolower($6) ~ /bot|spider|crawl/ {print $6}' | sort | uniq -c | sort -rn | head

# 404 扫描探测
sudo zcat -f /var/log/nginx/*access.log* | grep '" 404 ' | awk '{print $7}' | sort | uniq -c | sort -rn | head
```
