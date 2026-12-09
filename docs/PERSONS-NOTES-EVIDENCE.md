# T57–T65 书家与笔记验收证据

> 记录日期：2026-12-09 · 分支 `dev/wsl` · 基线 `f4a8d28b`
> 提交：`cb444423` T57、`4981f462` T58、`3ac366f8` T59、`0819680c` T60、`f4336c84` T61、`bf0bfc0d` T62、`f55533b2` T63、`6677487a` T64、`1dbccc49` T65；另有 `c4453c77` 更正 T13 §6.2（T16 D1）。
> 审查修正：`b2f6079e`、`d1fbe685`（JSONB）、`3cd8876a`、`cd0a5397`、`33a133a7`、`d80b1d38`、`73171fa2`、`5b350c5d`、`57192584`、`eb82d8c2`、`e95ccaed`。
> 环境：WSL2 Ubuntu，Node 24.23.0（根目录 `.nvmrc`），Python 3.12.3。**PostgreSQL 不可用、无浏览器自动化**；真实库与浏览器验收未完成，相关项均标“未验证”。

## 1. 验收命令与结果

前端（`frontend/`，Node 24）：

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `npm run lint` | 0 | 通过 |
| `npm run format:check` | 0 | 通过 |
| `npm test` | 0 | 44 个测试文件、375 项全部通过 |
| `npm run build` | 0 | TypeScript + Vite 构建通过；`NoteDetailPage` chunk 123.96 kB（gzip 38.28 kB），`NotesPage` chunk 2.88 kB（gzip 1.36 kB） |

后端（`backend/.venv`，`DATABASE_URL` 指向不可达地址以确认跳过路径）：

| 命令 | 结果 |
| --- | --- |
| `python -m pytest -q -rs` | **168 passed, 42 skipped**；42 项为 `tests/test_api.py` 依赖真实语料的跳过，**不计为通过** |
| `alembic heads` | `t61_note_publication (head)` |
| `alembic upgrade head --sql` | 生成 `t58_person_life_dates` 与 `t61_note_publication` 的升级 SQL |
| `alembic downgrade t61_note_publication:t58_person_life_dates --sql` / `...:t31_place_city --sql` | 生成对应回退 SQL |

> 本机无 `backend/.env`，未设置 `DATABASE_URL` 时 `Settings.from_env` 会在收集阶段直接报错；上表的 `pytest` 使用不可达占位 URL（`127.0.0.1:9`）以进入依赖数据库用例的跳过路径。**跳过不是通过**。

OpenAPI：连续两次 `npm run gen:api -- http://127.0.0.1:8000/openapi.json` 产物校验和一致；快照包含 16 条路径（新增 `/api/notes`、`/api/notes/{note_id}`）与 `NoteSummary`/`NotePage`/`NoteDetail`/`PersonPage`/`PersonWorkLink`/`PersonObjectLink`/`LifeDateEstimate`/`PersonLifeDates` 等模型。`backend/tests/test_openapi_snapshot.py` 在无数据库环境下比较 `app.openapi()` 与 `frontend/openapi.json`，防止契约漂移。生成源为本地 FastAPI 应用，**不含真实数据库数据**。

## 2. 逐项证据

### T57 书家查询接口完善

- `GET /api/people` 新增 `q`、`dynasty`、`scope=all|calligrapher`、`page`、`limit`；不传 `page` 保持裸数组，传 `page` 返回 `PersonPage` 信封。
- `PersonSummary` 新增 `calligrapher_state`、`roles`、`attributed_work_count`、`attributed_object_count`、`works_preview`；`PersonDetail` 新增 `sources`、`work_links`、`object_links`，保留旧 `works`/`objects`。
- 列表按“朝代 `sort_order` → `title_zh` → `Person.id`”排序，未知朝代排最后；署名与作品预览各一次批量查询，无逐卡详情请求。
- 证据：`backend/tests/test_people_contract.py`（23 项：P1–P9 状态向量、角色排序、预览选择、响应形态、scope EXISTS 方向/dynasty SQL 接线）、`frontend/tests/people-query.test.tsx`（3 项）。
- 未验证：真实库的角色/确定度分布、collation、别名检索、分页稳定性与 N+1；T30 真实语料检索仍未验证。

### T58 补充书家生卒与历史信息

- `people.life_dates` 为可空 JSONB 列（按批准方案）；`LifeDateEstimate` 支持 `certain`/`approximate`/`range`/`unknown`，校验 0、布尔、字符串、越界年份、倒置区间与多余字段；`PersonLifeDates` 只拒绝确定矛盾（最早生年 > 最晚卒年），单侧/重叠区间不误杀。
- 迁移 `t58_person_life_dates` 只加列、不回填、不设默认值；无效或非对象 JSON（缺字段、多余 key、倒置区间）在详情响应中归一为 `NULL` 并记录日志，不 500。
- 历史介绍继续使用 `zh`/`en`；人物级来源复用 `source_refs.entity_type='person'`（T16 D6）；未引入逐条生卒来源指针。
- 证据：`backend/tests/test_person_life_dates.py`（31 项）、offline upgrade/downgrade SQL。
- 未验证：真实 PostgreSQL 升级/回退与旧记录读取；真实人物语料未填入任何生卒值。

### T59 书家图录与 PersonCard

- 新增 `PersonCard`：姓名、英文名、别号、书家状态、草稿标记、原始角色、最多三条 `works_preview`，无作品但有实物署名时显示实物数；不发请求、不写“代表作”。
- `/persons` 以 `scope=calligrapher` 为默认，支持 `q`/`dynasty`/`scope`/`page` URL；显式 `?scope=all` 保留全人物查询并在总数上改用“人物”口径；无效 `scope` 被清理。
- 服务端顺序分组；未知朝代组兜底排在最后；分页、越界页“回到第一页”、加载、空态与失败重试接入；朝代名称加载失败时显示可重试错误与“朝代名称暂不可用”，不再暴露原始 ID。
- 证据：`frontend/tests/library-page.test.tsx`（10 项：默认/显式 scope、分组顺序、URL 往返、分页、空态、朝代名失败、无逐卡详情请求）。
- 未验证：360/768/1440 浏览器视觉与键盘操作；“时代待考”组和组内人数是**当前页**口径，跨页时该组可能只在最后一页出现。

### T60 书家详情完善

- 姓名按界面语言显示；生卒按 `life_dates` 展示确年/约年/区间/单侧/公元前，中文界面 raw 原始纪年优先、英文界面在 raw 为中文且有结构化年份时改用本地化年份，两侧用“生/卒”分开标注以避免区间歧义；缺失或**人物级来源为空**时显示“生卒待考”（缺来源不呈现确定结论）；简介按当前语言优先；草稿人物显示“草稿”而非“编辑按语”。
- `work_links` 分为“主要署名作品”与“其他关联”，复用 `WorkCard`；同一作品多角色合并，均显示角色/确定度；不写“代表作”。
- `object_links` 单独展示实物类型、存世、馆藏与角色；人物级来源按安全 URL 规则渲染；朝代链接到 `/chronology?dynasty=...`；返回 `/persons`。
- 证据：`frontend/tests/person-detail.test.tsx`（6 项）、`tests/dates.test.ts` 中生卒格式测试。
- 未验证：真实人物/作品/实物语料；浏览器布局与键盘焦点；逐条生卒来源（当前为人物级来源）。

### T61 笔记公开数据与发布日期

- `notes` 新增 `visibility`（默认/服务端默认 `private`）、`published_at`、`summary_zh`、`summary_en`。
- CHECK：`visibility IN ('private','public')`；公开必须 `reviewed` 且有 `published_at`；部分索引只覆盖 `public + reviewed`。
- 迁移 `t61_note_publication` 不回填、不自动公开旧记录；`order` 仍是内部序号。
- 证据：`backend/tests/test_note_publication_contract.py`（6 项）、offline upgrade/downgrade SQL。
- 未验证：真实库升级/回退、旧记录可见性与 CHECK 实际执行。

### T62 笔记列表 API

- `GET /api/notes` 始终返回 `NotePage`；`q` 只搜标题；排序 `published_at DESC, id ASC`；`limit` 默认 20、上限 100。
- 列表只返回 `id/title_zh/title_en/published_at/summary_zh/summary_en`，不含正文、`visibility`、`state`、`order`、分类、时期或关联 ID。
- `stats.notes` 改为公开谓词计数，不再硬编码 0。
- 单一公开谓词：`public + reviewed + published_at 非空且不晚于 CURRENT_DATE`。
- 证据：`backend/tests/test_notes_contract.py`（11 项）。
- 未验证：真实库的可见性、日期与分页结果；`CURRENT_DATE` 随数据库会话时区变化。

### T63 笔记详情 API

- `GET /api/notes/{note_id}` 复用同一公开谓词，只返回 `id/title_zh/title_en/published_at/zh/en`。
- 私有、草稿、无日期、未来日期与不存在统一 404 `note not found`，不泄露标题、日期或存在性。
- 两种正文均可为空，由前端区分“暂无正文”和“缺译”。
- 证据：`backend/tests/test_note_detail_contract.py`（7 项）；私有/缺失 404 使用“谓词感知”fake，删除或改坏公开谓词会返回私有行并使测试失败。
- 未验证：真实库上的统一 404 与正文读取。

### T64 个人笔记列表页面

- `/notes` 改为真实目录：标题、发布日期、当前语言摘要、详情链接；按接口顺序显示，不请求正文。
- `q`/`page` 进入 URL，支持分享恢复与翻页；搜索变化回到第一页。
- 空目录显示“暂无公开笔记。”，带 q 的空结果显示“没有符合条件的笔记。”，加载失败显示可重试错误，越界页显示“这一页没有结果”并可回到第一页；缺英文摘要时不回退中文摘要。
- 证据：`frontend/tests/notes-page.test.tsx`（9 项）、`tests/dates.test.ts` 发布日期格式测试。
- 未验证：浏览器视觉、真实公开笔记数据。

### T65 Markdown 笔记阅读页面

- 新增 `react-markdown@10.1.0`（MIT），仅在懒加载的 `NoteDetailPage` 中使用；构建证据：详情 chunk 123.96 kB / 38.28 kB gzip，列表 chunk 2.88 kB / 1.36 kB gzip。
- 安全边界：`skipHtml` 丢弃原始 HTML；不引入 `rehype-raw`；链接仅允许 http/https、同源根路径、页内 fragment；图片仅允许 https 与同源根路径，统一 `loading=lazy`、`decoding=async`、`referrerPolicy=no-referrer`；外链统一 `target=_blank` + `rel=noopener noreferrer` 并带 `↗` 外链标记；正文标题整体降一级，缺译提示在正文之前；渲染异常回退转义纯文本，正文变化时重建错误边界。图片许可与来源仍由编辑核实，代码不建立 host allowlist（按批准策略允许 https 图片）。
- 缺译与空正文使用不同文案；统一 404 复用详情页。
- 证据：`frontend/tests/note-detail.test.tsx`（12 项，含 T17 §5.7 XSS/危险协议/图片向量、长链接与宽图渲染）。
- 未验证：真实浏览器（Chromium/Firefox/Safari）中的脚本执行、窄屏溢出、真实图片加载与版权；jsdom 只能验证 DOM 结构。

## 3. 未验证事项汇总

1. **真实 PostgreSQL**：T58/T61 迁移升级/回退、旧记录、CHECK、索引、T57/T62/T63 的可见性与排序、分页拼接、查询计划。
2. **真实语料**：人物角色/确定度分布、空朝代、别名、匿名记录、笔记公开状态与正文、第三方引文版权。
3. **浏览器**：360/768/1440 布局、键盘焦点、触控目标、Markdown 真实渲染、图片加载、窄屏横向溢出。
4. **CI/PR**：仓库无 CI；本环境无 `gh`，未推送或创建 PR。

## 4. 风险与回滚

| 风险 | 缓解/回滚 |
| --- | --- |
| 真实库迁移失败 | 先在隔离测试库执行 `alembic upgrade head`；回退 `alembic downgrade t31_place_city`（会同时回退 T58/T61），或按 revision 分段回退 |
| 误公开笔记 | 将所有 `notes.visibility` 置回 `private`，或回退 T62/T63 端点；公开谓词集中于 `_note_public_condition` |
| 生卒坏数据 | 详情将无效 `life_dates` 归一为 NULL 并记日志；不会 500 或推断 |
| Markdown 注入/危险链接 | 协议白名单 + `skipHtml` + 自定义组件；测试覆盖；出现新绕过时回退到转义纯文本（`MarkdownErrorBoundary`） |
| 书家范围误标 | `scope=all` 保留全部人物；卡片/详情显示原始角色与确定度；不写“代表作” |
| 别名检索跨别名误命中 | 当前以空格拼接 `aliases` 数组做子串匹配；真实库若出现跨别名命中，改用 `unnest` 逐元素匹配并补测试 |
| 公开日期受数据库时区影响 | 公开谓词使用数据库 `CURRENT_DATE`；部署时确认会话时区与编辑口径一致，必要时改用显式日期参数 |
| 待考组跨页 | “时代待考”按服务端 `NULLS LAST` 排序，可能只在最后一页出现；页面已按当前页分组，完整定位依赖翻页 |
| 外部 Markdown 图片许可 | 按批准策略允许 https 图片并加 `no-referrer`；许可/来源由编辑核实，代码不判断版权；如需强制白名单，需另行批准 host allowlist |
| T58 revision 改写 | `t58_person_life_dates` 在本机由 JSON 改为 JSONB 时保留同一 revision；本环境没有任何数据库应用过旧版。若旧版曾离开本机，发布前需补一个 `ALTER COLUMN ... TYPE JSONB` 迁移 |
| 前端回归 | 每个任务独立提交，可按提交回退；OpenAPI/类型由生成脚本重建 |

## 5. PR 与审批记录

- 现有 PR：#1–#4 均已关闭（最新为 [#4 创建前端工程方案](https://github.com/yang963852/beitiezhijian/pull/4)）。本次 T57–T65 **未创建 PR**，`dev/wsl` 本地提交尚未推送。
- 维护者在 2026-12-09 会话中指示实施 T57–T65，并批准：T58 采用单列 `life_dates` JSONB 方案、T61 采用 T17 的 `visibility/published_at/summary_*` 方案、T65 采用 `react-markdown@10.1.0` 与协议白名单方案。T57/T59/T60/T62–T64 按 T16/T17 已确认决策实施。
