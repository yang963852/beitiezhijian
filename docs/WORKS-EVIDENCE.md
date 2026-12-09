# 作品与实物任务证据（T44–T49）

> 记录日期：2026-12-09
> 分支：`dev/wsl`
> 用途：按任务记录实际修改、可复跑命令、结果与未验证边界。未验证项不得计为通过。
> 环境限制：本机无可用 PostgreSQL 与种子语料，无浏览器自动化；因此真实库、真实语料与浏览器验收均标未验证。

## 总体验证矩阵

> 最终分支含审查修复提交（人物详情 JOIN、未知馆藏定位、地点作品入口、T16 确定度文案、署名 lang、URL 硬化），测试总数为 232。
> 计数校正：T45/T46/T47/T48 任务提交信息中的测试数量为近似值（12→此前写 14、23→21、12→13、7→8）；此前提交中的证据文档与提交信息计数均以本文件与最终分支的实际运行结果为准。

| 检查 | 本机结果 | 说明 |
| --- | --- | --- |
| 后端契约/无库测试 | `51 passed, 35 skipped` | 跳过均为 `tests/test_api.py` 的整模块数据库条件；不计为通过 |
| 前端单元/页面测试 | `232 passed`（25 文件） | 全部使用 fetch mock；不替代真实 API/浏览器 |
| ESLint / Prettier / `tsc` + Vite build | 通过 | Node 24.23.0（`.nvmrc`） |
| OpenAPI/类型生成 | 已重新生成 | 由运行中的 FastAPI 规范生成，未手改 |
| 真实 PostgreSQL 跨页/筛选/耗时 | **未验证** | 无测试库；6 项 T44 集成用例、T47/T48 语料用例均跳过 |
| 浏览器布局/地图真实选中/图片网络 | **未验证** | 无浏览器/地图 Key/授权图片 |

## T44 作品筛选与分页接口

### 实际修改

- `backend/app/schemas.py`：`WorkSummary` 增加 `collections: PlaceSummary[]`；新增 `WorkPage {items,total,page,limit}`。
- `backend/app/main.py`
  - `/api/works` 新增 `person`、`place`、`page`、`sort=id`；`limit` 默认 100、上限 500。
  - 不传 `page` 保持裸数组；传 `page` 返回信封。实测 FastAPI/Pydantic 的 `response_model=list[WorkSummary] | WorkPage` 可用，OpenAPI 生成 `anyOf`（推翻 T13 §4.1 “union 不可行”的旧判断；已由 `frontend/src/api/queries.ts` 作为唯一解析点）。
  - `person`/`place` 使用相关 `EXISTS` 子查询，作品不因多角色或多实物重复。
  - 排序按 T15 §6.1/Q5（细化 T13 §9.4）：`Dynasty.sort_order → 类型等级（数值组 0 / 仅朝代 1 / 待考 2）→ 数值锚点或 raw → Work.id`。`certain`/`approximate` 用 `year`；`range` 用 `start_year`（缺失用 `end_year`）；倒置区间不修补。年份只接受 JSON number（`json_typeof='number'`），`0`、字符串、非整数浮点与超出 JS 安全整数范围的值无效；`raw` 使用 `COLLATE "C"` 的码点序，缺失按空串。`sort=id` 保留旧的「朝代 → ID」次序。
  - 先在 SQL 完成筛选、排序、`LIMIT/OFFSET`，再批量构建摘要；实物统计与 `collections` 用一次 `GROUP BY`，地点摘要与地点计数各一次。
  - 人物详情的作品反查改用 `EXISTS`，不再对含 `json` 列的 `Works` 做 `SELECT DISTINCT`（PostgreSQL 的 `json` 无等值运算符，普通 `DISTINCT` 会 500）。
- `frontend/openapi.json`、`frontend/src/api/schema.ts`：重新生成。
- `frontend/src/api/client.ts`：`api.works` 返回 `WorkSummary[] | WorkPage`。
- `frontend/src/api/queries.ts`：`useWorks` 归一化为 `WorkListResult {items,total,page,limit,paged}`。
- `frontend/src/lib/url-params.ts`：`WORKS_PARAM_SPEC` 增加 `sort: "id"`，旧 `?sort=id` 链接会透传。
- `frontend/src/pages/CataloguePage.tsx`、`WorksPage.tsx`：适配 `.items`；T46 再重构检索页。

### 审查修复

- 人物详情的署名作品查询在 `ORDER BY` 引用 `dynasties.sort_order` 时必须显式 `JOIN dynasties`；仅用 `EXISTS` 去重而漏掉连接会生成缺列 SQL。已补连接，并在无库测试中断言 `JOIN dynasties ON dynasties.id = works.dynasty_id`。
- 年份排序从旧的正则 + `INTEGER` CAST 改为 `json_typeof='number'` + `NUMERIC` 有效区间，修复字符串年份被当作数字、`0.0/-0` 被接受、指数形式被拒绝与超大数可能溢出的问题。
- 人物详情不再对含 `json` 列的 `Works` 使用 `SELECT DISTINCT`（PostgreSQL `json` 无等值运算符）。
- 排序中的 `era`/`raw` 使用 `btrim` 判定，仅空白字符按缺失处理，与前端 `dates.ts` 的 trim 语义一致。

### 查询次数（后端 SQL 语句）

| 请求形态 | count | 作品页 | 批量统计 | 地点摘要 | 地点计数 | 合计 |
| --- | --- | --- | --- | --- | --- | --- |
| `?page=1&limit=50`（有实物地点） | 1 | 1 | 1 | 1 | 1 | **5** |
| 不带 `page`（有实物地点） | 0 | 1 | 1 | 1 | 1 | **4** |
| 无作品/无地点 | 1 或 0 | 1 | 0 | 0 | 0 | **2 或 1** |

- 调整前：先为全量作品逐条发两条 count，再截断；查询数随作品数线性增长。
- 调整后：与页大小无关，最多 5 条；真实 P50/P95 未测（无数据库）。

### 命令与结果

```bash
(cd backend && DATABASE_URL='postgresql+psycopg://test:test@127.0.0.1:1/test' \
  .venv/bin/python -m pytest -q -rs)   # 51 passed, 35 skipped
(cd frontend && source ~/.nvm/nvm.sh && nvm use 24 && \
  npm test && npm run lint && npm run format:check && npm run build)  # 最终分支 232 passed；T44 提交时点 143 passed
```

- `backend/tests/test_works_contract.py`（18 项，无需数据库）：双形态 OpenAPI、裸数组/信封、`LIMIT/OFFSET`、`EXISTS` 去重、count 查询覆盖全部筛选、T15 排序表达式（`json_typeof`/certainty/range/`COLLATE "C"`）、`sort=id`、批量统计、人物查询无 `DISTINCT`、查询次数。
- `backend/tests/test_api.py` 新增 6 项集成用例（跨页拼接无重复遗漏、人物/地点筛选集合、统计不收窄、T15 排序、越界页），本机无测试库全部跳过。
- `frontend/tests/works-query.test.tsx`（3 项）：裸数组/信封归一化与请求参数。
- `sort=id` 的 URL 参数层在此提交加入；页面透传测试见 T46。

### 未验证

- 真实 PostgreSQL 上的跨页拼接、人物/地点筛选、T15 排序与查询耗时；`EXISTS` 执行计划与索引命中。
- `collections` 语义：按 T13 §3.2 冻结为全部非空 `collection_place_id`（含 `last-known`）去重、按 `place.id` 排序；`PlaceSummary.object_count` 是该地点全量实物数，不是本作品在该地的件数。该字段目前无前端消费者，保留为已批准契约。
- `surviving_object_count` 口径：T13 §5 文字“非空非佚失”字面上会包含 `unknown`；实现沿用既有 `survival_status = 'surviving'`（`unknown` 不是存世证据，符合 AGENTS §4 缺失数据不得填充）。**待维护者确认并修订 T13 文字**。

### 风险与回滚

- T15 排序表达式展开后 SQL 较长；真实数据量下的执行计划与耗时未测。若成为瓶颈，可按 T50 的 `chronology` 派生列/表达式索引另行优化。
- 回归风险：年份/区间解析或排序键错误会影响作品列表次序。无数据库迁移、无生产结构变更；回退该提交即恢复旧排序与参数集。
- `sort=id` 的语义冻结为旧的 `Dynasty.sort_order, Work.id`；T15 §11.5 的表述需同步修订。

## T45 共享作品预览 WorkCard

### 实际修改

- 新增 `frontend/src/lib/dates.ts`：按 T13 §6.1/T15 §3/§7 判定五类日期（certain/approximate/range/dynasty/unknown），`raw` 优先；缺失 `certainty` 或未识别值不推断精度；无效年份（字符串、0、非整数、非安全整数）不构造；公元前显示为“公元前 N 年 / N BCE”；区间支持单边开放，倒置区间不交换；`raw` 未表达精度时补“约/区间”，年号中的“至”不误判。
- 新增 `frontend/src/components/WorkCard.tsx`：中文专名 + 可选英文名、可选年代、书体、中性实物统计（`现存 x/y`，零实物不渲染），整卡链接 `/works/:id`，`indexLabel` 可选。
- 新增 `frontend/tests/dates.test.ts`（12 项）与 `frontend/tests/work-card.test.tsx`（9 项）。
- 新增 i18n 键（zh/en 同步）：分页、筛选清除、年代/导读、关联地点、媒体等 T45–T49 所需键一次性加入 `Strings`，避免两套字典反复漂移。

### 未验证 / 决策

- **WorkCard 语言策略**：T45 卡要求“中文专名和可选译名”，T11 §2.2 说 `locale` 决定主/副标题。实现按 T45 卡：始终中文为主、英文为辅；`locale` 只影响年代文案。若维护者要求英文界面英文主显，需同步修订 T45 或 T11。
- `dates.ts` 在 T50 落地前是前端五类日期判定的临时权威；T50 增加响应 `chronology` 后应改为消费该字段，`dates.ts` 只保留文案格式化。
- 未实现 `variant: "card"`（T11 Q4 允许首版仅 row）；未实现可选摘要/朝代显示值入参（当前无消费者）。
- 编年页 `/chronology` 与书家页仍未收编 WorkCard，旧「石」徽章与按 ID 排序留 T51/T59；T45 验收仅覆盖组件与检索页。
- 长标题视觉、键盘焦点、360px 布局未在浏览器验证。

### 风险与回滚

- 日期展示错误会误导年代判断；`raw` 优先与“不猜年份”规则由 12 项单测覆盖。回退该提交即恢复旧的行内展示；无接口/数据变更。

## T46 改造作品检索页面

### 实际修改

- `WorksPage` 重写：碑/帖切换、朝代、关键词保留；书家/地点筛选从 URL 读取并回显为可清除 chip；使用 WorkCard；后端 `page` 信封驱动分页。
- 请求参数始终包含 `page`（默认 1）与 `limit`（默认 100），全部筛选进入 Query key；筛选变化删除 `page`；第一页在 URL 中省略 `page`。
- 分页：上一页/下一页、页码状态、越界空页与“回到第一页”；`aria-live` 状态。
- `?person=`/`?place=` 名称通过 `usePerson`/`usePlace` 单实体请求解析；失败回退 ID；英文界面优先 `title_en`/`name_en`。
- 清除按钮改为整 chip 单个 44px 按钮，`aria-label` 形如“清除书家筛选：蔡襄”，两个 chip 不重名。
- `WORKS_PARAM_SPEC` 增加 `sort=id` 透传；非法值清理。
- `tests/works-page.test.tsx` 扩展到 23 项：默认 page/limit、>100 条翻页与后退、空页重置、person/place chip 清除与保留其他条件、双语 chip、实体 404 回退、`sort=id` 透传与非法值清理、筛选变化回第一页。

### 未验证 / 已知限制

- 超过 100 条的真实后端样本与真实跨页拼接未验证；前端用 100+50 条 mock 证明交互。
- 翻页时 Query 进入 loading，列表与分页导航短暂卸载，键盘焦点可能丢失；留 T68 无障碍验收。
- person/place chip 会额外发起 1–2 个单实体请求（详情响应较大）；若成本不可接受，可改为通用标签 + ID，名称解析另设轻量接口（需接口批准）。
- 浏览器布局（360/768/1440）、真实输入法与长标题视觉未验证。

### 风险与回滚

- URL/查询键不一致会导致分享链接丢筛选；全部参数写入同一 spec 与 Query key。回退 WorksPage/tests 与对应提交即恢复旧检索页；WorkCard/dates 可独立保留。

## T47 完善作品文字档案

### 实际修改

- `WorkDetailPage`：
  - 事实表增加“创作年代”：`formatCompositionDate` 主文本 + `formatCompositionDateDetail` 结构化解释（原始纪年优先）。
  - 导读按语言回退：本语言缺失时展示另一语言并加“暂无英文译本/暂无中文文本”标签；双语皆无则不渲染整节。
  - 背景按语言回退；修复仅有 `background_en` 时被吞掉的问题。
  - 署名：10 个 `role` 与 `documented/approximate/disputed/unknown`（兼容 T13 的 certain/attributed/uncertain）中英文映射；确定度 tag；`person_id` 非空链接 `/persons/:id`，为空不链接。
  - 实物行显示类型、存世状态、`collection_kind` + 地点；来源改为常显 `Section`，显示 `accessed_at`（`<time>`）与安全 URL。
  - `useObjects` 增加 `{enabled}`；作品未成功加载或没有 `workId` 时不请求实物。
- `queries.ts`：`useObjects(params, {enabled})`。
- `labels.ts`：署名角色、确定度、馆藏类型映射。
- `tests/work-detail.test.tsx`（13 项）；`tests/url-safety.test.ts`（19 组向量）：年代、导读回退、署名标签/链接、实物 meta、来源日期/安全 URL、实物失败、无 workId/作品 404 不请求、英文背景、无 person_id 不链接。

### 审查修复

- 署名中英文名的 `lang` 属性按实际显示语言标注（英文界面主名为 `en`、中文副名为 `zh-Hans`，反之亦然）。
- 确定度文案按 T16 §6.2 统一为有据署名/大致署名/争议署名/署名待考；T16 同时确认 `disputed`/`unknown` 可链接人物页但须带标签。

### 未验证 / 决策

- **确定度枚举**：数据库 CHECK 为 `documented/approximate/disputed/unknown`；T16 §6.2/§10 D1 已确认四值文案（有据署名/大致署名/争议署名/署名待考），并明确 `disputed`/`unknown` 可以链接人物页但必须带确定度标签。实现按 T16 与 T47 卡，T13 §6.2 的文字需勘误（不再待决）。
- 真实语料中的 role/certainty 分布、`notes_en`/`review_note_en` 展示策略未验证；本任务只保证中文按语与待考。
- 浏览器阅读排版、长导读、双语切换未验证。

### 风险与回滚

- 争议署名若被误读为定论会误导读者；确定度 tag 与原始 role 同时展示，未做断言性措辞。回退该提交即恢复旧详情页；无接口变更（除 T44 已交付字段）。

## T48 实物与地点详情关联跳转

### 实际修改

- `ObjectDetailPage`：
  - 所属作品链接：`useWork(work_id)` 按需取标题，加载/失败时回退“所属作品”，不阻塞实物正文。
  - 现藏地点按 `collection_kind` 使用不同事实标签：`collection-institution→现藏`、`in-situ→原址保存`、`last-known→最后著录地点`、`unknown→馆藏待考`；不再把最后著录地点写成“现藏”。
  - `coords_state` 三态 tag：机构核实/二手来源/无坐标；只有非 `unknown` 才提供 `/?place=<id>` 地图链接。
  - 流传事件地点改标“历史流传地点”，链接文字取 `place_wording / short_label / 通用标签`，不逐事件请求地点详情。
  - 来源 URL 仅允许 http/https，其他协议降级为纯文本。
- `PlaceDetailPage`：
  - `coords_state` 替代固定“二手来源”；无坐标不提供地图链接，并显示“坐标信息：无坐标”。
  - `coordinate_meta` 以结构化键值原样展开（React 转义）。
  - 馆藏实物节增加说明与逐件 `collection_kind` 标签（现藏/原址/最后著录/待考）。
  - 地图链接固定 `/?place=<id>`（T09 §5.1；AtlasMap 已有深链选中聚焦）。
- `labels.ts`：`collectionKindsZh/En`；`survival` 补 `lost`。
- 新增 `frontend/src/lib/url-safety.ts`（与 T47/T49 共用）。
- `tests/object-detail.test.tsx`（8 项）、`tests/place-detail.test.tsx`（6 项）；含审查修复新增的未知馆藏定位与地点作品入口用例。

### 审查修复

- `collection_kind="unknown"` 时不再生成地图链接：馆藏断言未知，不能借地点坐标暗示当前馆藏。
- 地点页增加“查看该地点相关作品”链接（`/works?place=<id>`），让 T46 的地点筛选有可发现入口；书家筛选的入口仍属 T60。

### 未验证 / 已知限制

- 真实地图选中、历史/现藏地点的实际数据分布、`coordinate_meta` 真实取值未验证；T14 §4.3 与 §9.5 对 verification 缺失的回退表述不一致，实现按后端 §9.5（secondary）。
- `PlaceDetail.coordinate_meta` 在 Pydantic 中仍是 `Optional[dict]`；若真实数据为数组/字符串，详情可能 500。**未修改契约，需维护者决定是否放宽为自由 JSON**。
- 页内 BackLink 仍是固定出口（作品→/works、实物/地点→/）；完整路径返回依赖浏览器后退。未增加 history-aware 返回。
- 真实地图深链 `/?place=<id>` 的浏览器行为未验证（AtlasMap 深链聚焦有既有单测）。

### 风险与回滚

- `collection_kind` 误标会把历史地点读成现藏；四类标签与“历史流传地点”分离由单测覆盖。回退该提交即恢复旧详情页；无接口/数据变更。
- 地图链接仅在坐标非 `unknown` 时生成；不会产生假坐标。

## T49 实物图片与来源信息规范

### 实际修改

- 新增 `frontend/src/config/media.ts`：**显式媒体授权白名单**，默认空集合。`rights_evidence` 是非空自由文本，可能是“版权不明/仅限内部”等限制说明，因此不作为授权谓词；只有内容审核逐图核对后才能加入白名单。
- 新增 `frontend/src/components/MediaFigure.tsx`：
  - 展示条件三者同时成立：`approved`（白名单）、`rights_evidence` 非空、地址协议安全（https/同源路径）。
  - 任一不成立时不创建 `<img>`，不发起图片请求；展示“尚未通过公开审核/未提供授权依据”文字与 credit/license/获取日期（不公开 `rights_evidence` 原文，避免泄露内部备注）。
  - 可展示图片：正数宽高才输出属性、非空替代文字、`loading="lazy"`、`decoding="async"`、`fetchPriority="low"`、`onError` 文字回退。
- `ObjectDetailPage` 接入 `APPROVED_MEDIA_IDS`；默认空白名单下所有实物图片都不加载。
- 新增 `frontend/src/lib/url-safety.ts`：拒绝 `//host`、`/\host`、`\\host`、控制字符、`javascript:`、`data:`、`blob:`、`http:`；来源链接仅 http/https。
- `tests/object-media.test.tsx`（11 项）与 T47 已提交的 `tests/url-safety.test.ts`（19 组向量）。

### 审查修复

- 图片/来源 URL 判定要求显式 `https://`（来源为 `http(s)://`）绝对形式；拒绝 `https:foo`、`https:/foo` 与相对来源地址。
- 授权白名单、内部 `rights_evidence` 不公开、失败回退与延迟加载策略不变。
- `alt` 为空白字符串时回退到本地化“图像”标签，保证可访问名非空。

### 未验证 / 待批准

- **图片展示默认关闭**：本机无法核对任何真实媒体授权，白名单为空；因此 T49 验收中的“可展示图片属性”由组件单测（`approved=true`）覆盖，真实图片、真实授权与首屏网络瀑布未验证。逐图授权研究属内容审核（任务卡拆分条件）。
- **`Media.sources` 未新增**：`source_refs` 已支持 `media`，但把 `sources` 加入 `Media` 响应属于接口契约变更，按 AGENTS §8 待维护者批准；当前以 creator/credit/license/acquired 作为公开来源信息。
- **后端未隐藏非公开资源 URL**：当前只在浏览器端阻止 `<img>` 请求，API 仍返回 `asset_path_or_url`。若要在 API 层不暴露 URL，需要新增 `display_allowed`/公开状态字段（接口变更，待批准）。
- 缺少图片宽高时的布局稳定性（CLS）与真实图片加载失败未在浏览器验证。

### 风险与回滚

- 授权误判风险高；采用 fail-closed 白名单，默认不加载任何图片。回退该提交即恢复 T48 的旧媒体块（无授权门控），但不建议在真实语料上这样做。
- 白名单是代码常量；新增图片需要内容审核 + 代码变更。若维护者批准结构化 `rights_status`，应改为数据驱动。

## 需维护者确认的事项（汇总）

1. **T49 授权模型**：是否批准新增结构化 `rights_status` / `Media.sources` / 后端 `display_allowed`（并在 API 层隐藏非公开 URL）；或维持当前前端白名单 + 内容审核流程。
2. **T13 §6.2 文字勘误**：统一为数据库四值 `documented/approximate/disputed/unknown`；按 T16 §6.2，`disputed`/`unknown` 可链接人物页但必须带确定度标签（实现已按此执行）。
3. **T13 `surviving_object_count` 文字**：实现为 `survival_status='surviving'`；若契约本意是“非佚失”（含 unknown），需显式修订并说明知识断言依据。
4. **T45/T11 语言策略**：历史名物是否始终中文主显；当前按 T45 卡。
5. **`PlaceDetail.coordinate_meta`**：是否放宽为自由 JSON（数组/字符串不再 500）；当前契约仍为 dict。
6. **T46 person/place chip 名称解析**：接受额外 1–2 个详情请求，或改为 ID 标签/轻量摘要接口。
7. **T44 `sort=id` 文档**：T13/T15 对回落语义表述冲突，实现冻结为旧 `Dynasty.sort_order, Work.id`；需同步修订 T15 §11.5。

## 回滚方式

- 每个任务一个提交；按 T44 → T49 顺序回退对应提交即可。
- 无数据库迁移、无生产结构变更；`openapi.json`/`schema.ts` 随 T44 提交一起回退。
- T49 回退后媒体块恢复为无授权门控的旧实现，需同时停用真实图片或恢复白名单策略。
