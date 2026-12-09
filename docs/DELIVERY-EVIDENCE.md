# T67–T72 质量与交付验收证据

> 记录日期：2026-12-09 · 分支 `dev/wsl`
> 环境：WSL2 Ubuntu，Node 24.23.0（`.nvmrc` = `24`）；**无浏览器自动化、无可用 PostgreSQL**。真实浏览器、真实语料与生产托管均未验证，相关项如实标注。
> 本文件按任务顺序追加；每个任务单独提交，可独立回退。

## T67 深链接与完整浏览路径验收

### 1. 前置与范围

- 前置 T28、T39、T48、T52、T60、T65 均已完成并在任务索引勾选。
- 本任务只做验收与测试，不改生产服务器、不改路由契约。

### 2. 命令与结果

前端（`frontend/`，Node 24）：

| 命令                                                                | 结果                               |
| ------------------------------------------------------------------- | ---------------------------------- |
| `npx vitest run tests/deep-links.test.tsx`                          | 4 项通过                           |
| 全量 `npm run lint` / `format:check` / `npm test` / `npm run build` | 见本任务提交前的最终检查；全量通过 |

新增 [`frontend/tests/deep-links.test.tsx`](../frontend/tests/deep-links.test.tsx)：

1. 直接打开 `/works?dynasty=han&category=bei&q=石门&page=2`，请求参数与界面筛选一致；卸载后同 URL 重新挂载（模拟刷新）仍恢复同一筛选与翻页。
2. 地图 `/?place=p1` 预览 → `/places/p1` → `/objects/o1` → `/works/w1` → `/chronology?year=185#work-w1` 全链路可点击到达。
3. `/persons?dynasty=han&q=王` → 书家详情 → 作品详情；浏览器后退两次恢复 `/persons` 及原查询串。
4. `/notes` 列表点击进入 `/notes/n1`；正文与返回 `/notes` 链接正确。

既有 `tests/routing.test.tsx` 继续覆盖：

- 旧路径 `/catalogue`、`/library`、`/work/:id`、`/object/:id`、`/place/:id`、`/person/:id` 重定向并保留查询串，使用 `replace` 不产生循环。
- 未知路径显示 404；实体 404 与网络/5xx 重试区分；动态参数名指向正确 API。

### 3. 静态托管模拟（非生产配置）

本机无浏览器，无法验证真实浏览器刷新/后退；用临时 Node 静态服务器模拟 `dist` 托管与 SPA 回退，并把 `/api` 反代到本机 FastAPI（`DATABASE_URL` 指向不可达地址）。临时服务器脚本不提交。

| 请求                  | 结果                                                         |
| --------------------- | ------------------------------------------------------------ |
| `/works/w1`           | 200 `text/html`（SPA 回退）                                  |
| `/objects/o1`         | 200 `text/html`                                              |
| `/places/p1`          | 200 `text/html`                                              |
| `/persons/p1`         | 200 `text/html`                                              |
| `/notes/n1`           | 200 `text/html`                                              |
| `/work/w1?q=x`        | 200 `text/html`（客户端再重定向到 `/works/w1?q=x`）          |
| `/catalogue?year=779` | 200 `text/html`（客户端再重定向到 `/chronology?year=779`）   |
| `/does-not-exist`     | 200 `text/html`（客户端渲染 404）                            |
| `/api/health`         | 200 `application/json`                                       |
| `/api/works/w1`       | 500 `text/plain`（数据库不可达；非 HTML，未被 SPA 回退吞掉） |
| `/api/does-not-exist` | 404 `application/json`                                       |

推荐的托管规则（**未修改任何生产配置**）：

```nginx
location / { try_files $uri $uri/ /index.html; }
location /api/ { proxy_pass http://127.0.0.1:8000; }
```

### 4. 未验证事项

- 真实生产/测试静态托管（Nginx、Caddy、对象存储等）的刷新与深链接行为。
- 真实浏览器的新窗口、前进/后退、缓存与刷新表现。
- 真实数据库与真实 API 数据下的深链接内容。
- 旧路径在外部已分享链接中的长期兼容性。

### 5. 风险与回滚

| 风险                                | 缓解 / 回滚                                                            |
| ----------------------------------- | ---------------------------------------------------------------------- |
| SPA 回退把 `/api` 吞成 `index.html` | 托管层必须把 `/api` 放在回退规则之前；本次只用临时服务器验证，不改生产 |
| 后退丢失筛选                        | 筛选由 URL 唯一维护；本次测试覆盖书家筛选后退恢复                      |
| 测试只覆盖 jsdom                    | 真实浏览器验收留给 T68/T72；不以 jsdom 结果代替浏览器证据              |

回滚：`git revert <T67 提交>`。本任务仅新增测试与文档，无生产配置变更。
