# T15 编年数据契约设计

> **任务状态**：设计完成，六项决策已确认（2026-12-09，细则见 §11）；T50/T51/T19 尚未实施。
> **前置条件**：T07 OpenAPI 与后端能力审计（已完成）、T13 作品与实物接口契约设计（决策已确认，`composition_date` 键集已冻结）。
> **关联文件**：`B/app/models.py`、`B/app/schemas.py`、`S/pages/CataloguePage.tsx`
> **非目标**：不编写 Three.js 场景，不臆造日期，不修改数据库，不实施 T50/T51/T19。

---

## 1. 现状核实

### 1.1 现有端点与响应模型

| 端点 | 响应模型 | 与编年相关的现状 |
|------|----------|------------------|
| `GET /api/dynasties` | `Dynasty[]` | 返回 `start_year`、`end_year`、`sort_order`，按 `sort_order` 排序（main.py:311-318） |
| `GET /api/works` | `WorkSummary[]` | 只支持 `dynasty`、`category`、`q`、`limit`；无年份窗口、无分页、无日期类型筛选（main.py:321-346） |
| `GET /api/works/{work_id}` | `WorkDetail` | 继承 `WorkSummary` 的 `composition_date`（schemas.py:150-164） |
| `GET /api/objects` | `ObjectSummary[]` | 含独立的 `production_date`，与作品创作年代无关（schemas.py:168-179） |

### 1.2 字段实况（models.py / schemas.py 核实）

- `Work.composition_date` 是非空 JSON 列（models.py:95），当前为自由字典，无 Pydantic 结构约束；生成的 OpenAPI 类型是 `{[key: string]: unknown}`（`frontend/src/api/schema.ts:636`、`:711`）。迁移中使用的是 `sa.JSON()`（migrations/versions/bad834379514_initial_schema.py:119），PostgreSQL 实际类型为 `json` 而非 `jsonb`；模型注释中的“JSONB”是叙述性说法。本文 §10 的查询示例按 `json` 运算符书写；若未来要改列类型或加 GIN 索引，属结构变更，需另行批准。
- `Work.dynasty_id` 是必填外键（models.py:91-93），`Work.dynasty_qualifier` 是可空文本（models.py:94）。因此**每件作品都已有朝代归属**，但“有朝代归属”不等于“创作年代已考定”。
- `Dynasty` 有 `start_year`/`end_year`/`sort_order`（models.py:61-63）；测试期望 21 个朝代且按 `sort_order` 有序（backend/tests/test_api.py:42-46）。
- `Object.production_date` 是独立的非空 JSON 列（models.py:151）；`ProvenanceEvent.date` 是流传事件日期（models.py:220）。两者都不是作品创作年代。
- `WorkSummary` 当前只有 `dynasty_id`、`dynasty_qualifier`、`composition_date`，没有归一化年代字段（schemas.py:136-147）。

### 1.3 前端现状

- `CataloguePage.dateText()` 只做一件事：`year != null` 就显示 `year`，否则显示 `raw`（CataloguePage.tsx:21-27）。后果：
  - `certainty=approximate` 会被显示成确定年份；
  - `certainty=range` 的区间被丢弃；
  - 缺失 `certainty` 时无从判断精度；
  - 不做公元前格式化，也不区分“只知朝代”和“待考”。
- 编年列表组内按作品 ID 排序（CataloguePage.tsx:49），不是按年代；请求固定 `limit: 500`（CataloguePage.tsx:32），第 501 条不可达。
- 作品详情只显示 `dynasty_qualifier ?? dynasty_id`（WorkDetailPage.tsx:43），没有展示 `composition_date`，原始纪年在详情页不可追溯。
- 列表用 `surviving_object_count > 0` 标“石”（CataloguePage.tsx:113-127），这是 T51 的载体语义问题，不属于 T15 的年代契约；T15 只指出日期展示与排序需要统一。

### 1.4 数据可核实性声明

本环境**无法读取数据库**：`DATABASE_URL` 未设置，`127.0.0.1:5432` 连接被拒绝，系统也没有 `psql`/`pg_isready`；仓库内没有提交种子数据或 `composition_date` 样本，`.private/` 为空。因此以下事实**未验证**：

- `composition_date` 的实际键分布、类型（整数/浮点/字符串）、`certainty` 取值分布；
- `raw` 的实际写法、是否全部非空、是否已有原始纪年；
- `era` 是否填充、与 `dynasty_id` / `dynasty_qualifier` 是否一致；
- 是否存在负年份（公元前）、年份 0、开放区间、起止倒置的区间；
- `production_date` 是否复用同一套键。

本设计只依据 T13 §6.1 / §9.3 已冻结的键集与当前代码结构定义契约；**样本核实前，任何依赖具体数据分布的结论都标“未验证”**。核实命令与顺序见 §10。

---

## 2. 实体边界：作品创作年代、实物制作年代、事件日期

| 数据 | 语义 | 在编年契约中的用途 | 禁止 |
|------|------|--------------------|------|
| `Work.composition_date` | 碑帖作品的创作/书写年代 | **唯一**进入编年窗口、排序和年代展示的字段 | 不从 `production_date`、`dynasty_id`、`raw` 文本猜测年份 |
| `Object.production_date` | 具体实物（原石、拓本、墨迹等）的制作年代 | 仅用于实物详情；不进入作品编年 | 不因作品年代未知而用实物年代顶替 |
| `ProvenanceEvent.date` | 流传/收藏事件的发生时间 | 仅用于流传时间线 | 不作为创作年代或实物制作年代 |
| `Dynasty.start_year` / `end_year` | 朝代起止范围 | 朝代分组与时间轴背景的参考 | 不取值或取中点填入作品年代；不据此把作品放进年份窗口 |
| `Work.dynasty_qualifier` | 如“东汉晚期”的展示性修饰语 | 仅展示 | 不解析其中的年份或朝代来补年代 |

**核心约束**：作品年代未知时，宁可显示“待考/仅朝代”，也不得从上述任何旁支数据反推。实物年代与作品年代永远分列、分查。

---

## 3. 五类日期定义（实施步骤 2）

T13 §9.3 已冻结 `composition_date.certainty` 为四个存储值：`certain`、`approximate`、`range`、`unknown`。T15 **不修改该枚举**，而是在响应层派生第五类 `dynasty`，形成五类编年类型：

| 派生 `kind` | 判定条件（按顺序匹配） | 可比区间 `[start_year, end_year]` | 说明 |
|-------------|------------------------|-----------------------------------|------|
| `certain`（确年） | `certainty="certain"` 且 `year` 为有效年份 | `[year, year]` | 一个确定年份 |
| `approximate`（约年） | `certainty="approximate"` 且 `year` 为有效年份 | `[year, year]` | 约年仍以该年为**唯一**数值锚点；不自动加容差 |
| `range`（区间） | `certainty="range"` 且至少一个有效边界 | `[range_start 或 -∞, range_end 或 +∞]` | 允许单边开放；不倒置、不取中点 |
| `dynasty`（只知朝代） | 无有效数值锚点，且 `era` 为非空字符串 | `[null, null]` | 只有朝代级信息，没有年份锚点 |
| `unknown`（待考） | 无有效数值锚点，且 `era` 为空/缺失 | `[null, null]` | 连结构化朝代级年代也没有 |

### 3.1 判定顺序（已冻结）

```text
1. certainty == "certain"     且 year 有效        → certain
2. certainty == "approximate" 且 year 有效        → approximate
3. certainty == "range"       且区间有效          → range
4. era 为非空字符串                                → dynasty
5. 其余                                             → unknown
```

关键规则：

- **缺 `certainty` 不推断精度**。只有 `year` 而没有 `certainty` 时，不自动当作确年或约年；按第 4/5 步回退。数据补齐属独立的数据核实/迁移事项（§10）。
- **`certainty` 未识别值不猜测**。未知枚举值按第 4/5 步回退，绝不当作 `certain`。
- **`certainty=approximate` 不扩展成区间**。若记录同时带 `range_start/range_end`，契约仍以 `year` 为点，忽略区间字段并记入数据校验；不擅自给约年加 ±N 年。
- **`certainty=range` 的边界**：至少一个边界有效；两边都有时要求 `range_start <= range_end`。若倒置，**不交换**（交换会掩盖数据错误），按第 4/5 步回退，仍可在普通列表/朝代浏览中访问。
- **`range` 两边相等仍保持 `range`**，不提升为 `certain`，因为原始资料只支持区间语义。
- **`era` 是结构化字段，不从 `raw` 解析，也不从 `dynasty_id` 自动填充**。`dynasty_id` 是每件作品都有的编辑分类；若拿它当“只知朝代”的依据，`unknown` 将永远不可表示。`era` 表示“纪年资料本身写到的朝代”，缺失时保守归入待考。
- **`dynasty_qualifier` 不参与判定**，仅展示。
- **有效年份**：JSON 整数（布尔值不算）；可接受整数值的浮点（如 `185.0`）并归一为整数；字符串、`null`、非整数浮点无效。负数表示公元前，允许。年份 `0` 不是历史纪年中的有效年份，视为无效锚点并记入数据校验，不静默改为 `-1` 或 `1`；若未来数据采用天文纪年（以 0 表示公元前 1 年），须在数据核实阶段显式转换并记录依据，不能在读取时临时猜测。
- **有效区间**：边界同样是上述“有效年份”；`range_start`/`range_end` 至少一个有效。单边开放是合法数据，不是缺失错误。

### 3.2 为什么不使用朝代的起止年兜底

`Dynasty.start_year/end_year` 是朝代范围，不等于某件作品的创作年代。用朝代起点、终点或中点填充会制造“精确到某年”的假象，并让同一作品在多个年份窗口中出现。契约明确：**`dynasty`/`unknown` 没有数值锚点，不进入年份窗口**；它们通过朝代分组、待考入口和详情页保持可访问。

---

## 4. 归一化响应契约（已确认新增）

### 4.1 响应字段

为让后端窗口/排序与前端列表/三维视图共用同一套判定，在 `WorkSummary`（`WorkDetail` 继承）增加一个**派生只读字段**：

```json
"chronology": {
  "kind": "certain | approximate | range | dynasty | unknown",
  "start_year": 185,
  "end_year": 185
}
```

> 上例仅示字段形状，数值不是真实碑帖记录。

- `start_year` / `end_year` 为闭区间端点；`certain`/`approximate` 时两者相等；`range` 时可为 `null`（该侧无界）；`dynasty`/`unknown` 时两者均为 `null`。
- 默认值：`{"kind": "unknown", "start_year": null, "end_year": null}`，保证旧数据与旧客户端都能序列化。
- **派生而非存储**：在响应构建函数（`_work_summary` / `_work_detail`）中从 `composition_date` 计算，不新增数据库列、不做 Alembic 迁移。`composition_date` 仍是唯一事实源，`chronology` 只是它的规范化投影；两者不一致视为实现缺陷，由测试禁止。
- 不在 `chronology` 中重复 `raw`；原始纪年继续从 `composition_date.raw` 读取。

### 4.2 理由

- 后端做窗口查询和排序时必须实现一次判定；前端做展示时必须实现一次判定。若各写一套，精度规则容易漂移。服务端派生后，前端只负责本地化文案。
- 测试可以同时断言 `composition_date`（原始证据）与 `chronology`（规范化结果），把“原始纪年可追溯”和“视图共用可靠年代”拆开验证。
- 旧客户端忽略未知字段；新增字段全部有默认值，不构成破坏性变更。
- **仍需警惕 SQL 与 Python 的双实现**：窗口筛选必须在 SQL 层表达同一判定，响应构建用 Python 计算 `chronology`。T50 必须用 §9 的同一组向量分别验证“SQL 命中集合”与“逐行派生结果”一致，不能只测其中一侧。

> **未采纳备选方案（记录备查）**：若不增加响应派生字段，则保持 `composition_date` 原样，由 T50 的 Python 查询函数与 T51 的共享 TS 函数各自实现 §3 规则，并以 §9 的同一组测试向量对齐。本设计未采用该方案：服务端派生更符合“前端不实现业务逻辑”的分层约束，并避免 Python/TS 双实现；代价是仍需 SQL/Python 一致性测试（见上一条）。

---

## 5. 年代窗口查询契约（实施步骤 3）

### 5.1 参数

```text
GET /api/works?
  year_start=<整数>&      # 窗口下限（含）
  year_end=<整数>&        # 窗口上限（含）
  date_kind=<kind>&       # 可选：certain|approximate|range|dynasty|unknown
  dynasty=<dynasty_id>&   # 现有
  category=<bei|tie>&     # 现有
  q=<text>&               # 现有
  page=<n>&limit=<n>      # T13 已冻结的分页契约
```

- `year_start`/`year_end` **全有或全无**：只出现一个 → `400`，错误信息指明缺失参数；两者都缺 → 不施加窗口（现有请求零改动）。
- 两者均为整数，允许负数（公元前）；`year_start <= year_end`，相等表示单年窗口；违反 → `400`。非整数类型由 FastAPI 参数校验返回 `422`，语义错误（只出现一个、起止倒置）返回 `400`。
- **不夹紧、不回绕**：窗口超出数据范围返回空结果，不静默改成最近年份。
- `date_kind` 可选，精确匹配 §3 的派生类型；非法枚举值按框架校验返回 `422`（URL 侧由 T27 在写请求前清除）。
- **API 不接收 T10 的 `year` 定位参数**。`year` 是前端定位状态，不进入查询键（T10 §3.2、§5）；T51/T52 将它换算成实际窗口端点后请求 `year_start`/`year_end`。窗口大小由列表/三维视图的展示尺度决定，不在本契约中写死。

### 5.2 区间相交规则

对每件作品先按 §3 得到可比区间，再判断是否与请求窗口 `[year_start, year_end]` 相交：

```text
certain / approximate:  lower = upper = year
range:                  lower = range_start（缺失记 -∞）
                        upper = range_end  （缺失记 +∞）
dynasty / unknown:      无数值锚点，不参与窗口查询

命中条件：lower <= year_end AND upper >= year_start
```

- **包含边界**：窗口端点上的作品计入。
- `certain`/`approximate` 是点区间；`range` 是闭区间；单边开放只约束存在的一侧。
- **不计算约年容差、不取区间中点、不用朝代起止年扩展区间**。
- `dynasty`/`unknown` 在任意年份窗口中都**不出现**；它们通过 `date_kind=dynasty`/`date_kind=unknown`、朝代浏览和详情页访问。
- 窗口内无结果 → `200` + 空 `items`（T13 分页信封）或裸数组（未传 `page` 的兼容形态），不报错。

### 5.3 与现有筛选的组合

- 窗口、`date_kind` 与 `dynasty`、`category`、`q`、`person`、`place` 全部按 **AND** 组合。
- `date_kind` 与窗口同时出现时也按 AND：例如 `date_kind=unknown&year_start=…` 必然为空，这是合法空态，不返回错误。
- 地点/人物筛选用 `EXISTS` 或去重连接实现，避免一件作品因多条署名/多件实物被重复返回（T13 §3、§4）。

### 5.4 与 T10 URL 的衔接及已知限制

- T10 的 `/chronology?year=779` 只负责定位，不进入查询键；本契约的窗口端点是 T51/T52 的内部换算结果。
- T10 §6 规定 `year` 非正数时删除，因此**公元前作品无法用 `year` 链接定位**。本契约保持 API 接受负年份；T52 对公元前作品应使用朝代定位，不构造 `year=-…`。这是已记录的兼容限制，不通过改 T10 静默绕过；若未来要支持公元前 URL 定位，应单独修订 T10/T52。

---

## 6. 排序、去重与分页（实施步骤 3）

### 6.1 排序键

在 T13 §9.4 冻结的“朝代 → 年 → ID”基础上，T15 细化如下：

```text
Dynasty.sort_order ASC
→ 组内类型等级：
    0 = certain / approximate / range（有数值锚点）
    1 = dynasty（只知朝代）
    2 = unknown（待考）
→ 等级 0（数值组）：
    数值锚点 ASC
      certain / approximate: year
      range: start_year（缺失时用 end_year；两者都无则本不应进入数值组）
    → Work.id ASC
→ 等级 1/2（无数值锚点）：
    raw 的 Unicode 码点升序（raw 缺失按空串）
    → Work.id ASC
```

- 同年作品按 `Work.id` 升序，保证稳定。
- 数值组始终排在仅朝代/待考之前；后两组沉底，不穿插到有年份的作品之间。
- `sort=id` 兼容参数（T13 §9.4）继续保留：仍施加窗口/类型筛选，但排序回落到 `Work.id`。
- `raw` 用码点序而非依赖数据库区域排序规则，保证不同环境可复现；**不声称这是中文音序或笔画序**。

### 6.2 去重

- 一次响应中每件 `Work.id` **只出现一次**。若 `person`/`place` 筛选引入多行连接，用 `DISTINCT`/`EXISTS` 消除，不按标题去重。
- 同名不同 ID 的作品各自保留（T14 §6.3 的同名原则在此同样适用）。
- 一件区间作品跨多个年份窗口时，会在**不同窗口**各出现一次；这是区间相交的应有结果，不是“无故重复”。同一窗口/同一页内绝不重复。
- 每件作品始终通过稳定 ID 的详情路由访问；列表重复出现不改变详情目标。

### 6.3 分页

- 使用 T13 §4 已冻结的信封：`{items, total, page, limit}`；不传 `page` 时保留裸数组兼容形态。
- `total` 为满足全部条件（含窗口与 `date_kind`）的**去重作品数**；`page` 从 1 开始，越界返回空 `items` 且 `total` 正确，不回绕。
- 同一筛选 + 同一窗口 + 同一排序下，跨页拼接无重复、无遗漏。
- 实现必须在 SQL 层完成筛选、排序和分页后再构建摘要；**不得沿用当前“先为全量作品逐条统计再截断 `[:limit]`”的写法**（main.py:346）。这既是正确性问题，也是当前 500 条上限的根因。
- `limit` 默认 100、上限 500 沿用 T13；超过 500 条的集合通过翻页访问，第 501 条可达（T50/T51 验收）。

---

## 7. 展示规则（列表与三维视图共用）

### 7.1 文本优先级

1. **`composition_date.raw` 非空时优先展示原文**，它是可追溯的纪年锚点；结构化字段负责定位、筛选和补充说明，不负责改写原文。
2. `raw` 缺失或为空（违反 T13 契约的历史数据）时，按 `kind` 用本地化模板构造；**绝不解析其它文本字段来补年份**。
3. 列表可以压缩排版，但不得丢弃精度限定（“约”“区间”“仅朝代”“待考”）；详情页必须完整显示 `raw` 与结构化解释。
4. **`raw` 优先不等于只显示 `raw`**：若原文本身没有表达 `kind` 的精度（例如 `raw` 只写年份而 `certainty=approximate`），展示时应补充“约”；若原文已写“约/区间/待考”，不重复添加。

| `kind` | 有 `raw` | 无 `raw` 时的最小文案 | 禁止 |
|--------|----------|----------------------|------|
| `certain` | 显示 `raw` | 年份数字 | 把约年/区间的原文当作确年 |
| `approximate` | 显示 `raw` | “约 {year} 年” | 省略“约”；显示为裸年份 |
| `range` | 显示 `raw` | “{start}–{end}”；单边为“早于/晚于 {year}” | 取中点；只显示一端而不说明开放 |
| `dynasty` | 显示 `raw` | `era`（或朝代名）+ “仅朝代” | 把朝代起止年显示成作品年份 |
| `unknown` | 显示 `raw` | “待考” | 编造年份或朝代级年代 |

- 公元前年份统一本地化为“公元前 N 年 / N BCE”，不要显示负号；`raw` 已含“公元前”时不要重复前缀。
- `dynasty_qualifier` 只作辅助文本展示，不参与任何日期计算。
- 列表分组仍按朝代 `sort_order`；组内顺序必须采用 §6 的服务端排序，不得像现状那样按 ID 重排（CataloguePage.tsx:49）。

### 7.2 三维视图的数据约束

T15 不设计场景，只冻结数据侧约束（供 T19/T53/T54）：

- 数值组作品以 `[start_year, end_year]` 映射到柱面；点作品是零宽区间，区间作品必须保留跨度，不得只取起点而不标识区间。
- `dynasty`/`unknown` **没有合法的轴位置**；三维视图必须提供列表/侧栏等非轴访问路径，不得把它们放到某个虚构年份。
- 三维视图与二维列表使用**同一窗口、同一排序结果**，不得在客户端另按 ID 排序。
- 实物 `production_date` 不出现在作品时间轴上。

---

## 8. 缺失值、异常与回退

| 场景 | 契约 |
|------|------|
| `composition_date` 缺失 / 不是对象 | `kind=unknown`，无锚点；普通列表与详情仍可访问；展示“待考”，不 500 |
| `raw` 缺失/为空 | 有结构化字段则按 §7 构造文案；否则“待考”；数据校验记录，不阻塞读取 |
| `certainty` 缺失但有 `year` | 不推断精度；按 `era` 有无回退到 `dynasty`/`unknown`；数据校验记录 |
| `certainty=certain` 但 `year` 无效 | 回退到第 4/5 步，不把无效值当锚点 |
| `certainty=approximate` 但 `year` 无效 | 同上 |
| `certainty=range` 但边界都无效，或 `range_start > range_end` | 不交换、不修补；回退到第 4/5 步；数据校验记录 |
| `era` 缺失但 `dynasty_id` 存在 | 归入 `unknown`（待考）；`dynasty_id` 仅作编辑分组，不冒充年代证据 |
| `date_kind=unknown` 且同时给年份窗口 | 合法空结果，不报错 |
| 窗口只有一个端点 / `year_start > year_end` | `400`，指明参数 |
| URL 侧 `year` 非数字/非正数 | 按 T10 删除，默认视图；不构造虚构年份 |
| 旧客户端不传新参数、不读 `chronology` | 现有请求与响应形态不变；新增字段有默认值 |
| 超过 500 条作品 | 通过分页访问；不得截断丢失 |
| 作品年代未知、实物有制作年 | 仍按作品年代待考展示；**不**用实物年代顶替 |

---

## 9. 测试样例（合成分支向量，非历史记录）

以下 JSON 均为**契约测试向量**，用于验证 §3 的判定与 §5 的窗口行为，不代表任何真实碑帖的年代结论。实现时放入 T50 后端测试与 T51/T19 前端纯函数测试。

| # | `composition_date`（合成） | 期望 `kind` | 期望 `[start, end]` | 窗口断言 |
|---|----------------------------|-------------|---------------------|----------|
| V1 | `{"raw":"示例确年 200","certainty":"certain","year":200,"era":"示例朝代"}` | `certain` | `[200,200]` | `[190,210]` 命中；`[201,210]` 不命中 |
| V2 | `{"raw":"约 200","certainty":"approximate","year":200,"era":"示例朝代"}` | `approximate` | `[200,200]` | 同 V1；不因“约”扩展容差 |
| V3 | `{"raw":"700–750","certainty":"range","range_start":700,"range_end":750}` | `range` | `[700,750]` | `[690,700]`、`[750,760]` 均命中（边界含）；`[751,760]` 不命中 |
| V4 | `{"raw":"早于 800","certainty":"range","range_start":null,"range_end":800}` | `range` | `[null,800]` | `[700,750]` 命中；`[801,900]` 不命中 |
| V5 | `{"raw":"晚于 700","certainty":"range","range_start":700,"range_end":null}` | `range` | `[700,null]` | `[800,900]` 命中；`[600,699]` 不命中 |
| V6 | `{"raw":"示例朝代","certainty":"unknown","era":"示例朝代"}` | `dynasty` | `[null,null]` | 任意年份窗口都不命中；`date_kind=dynasty` 可查 |
| V7 | `{"raw":"待考","certainty":"unknown"}`（或无 `era`） | `unknown` | `[null,null]` | 任意年份窗口都不命中；`date_kind=unknown` 可查 |
| V8 | `{"raw":"示例确年 200","certainty":"certain","year":"200"}` | `unknown`（无 `era`） | `[null,null]` | 字符串年份不锚定；数据校验报告 |
| V9 | `{"raw":"倒置区间","certainty":"range","range_start":750,"range_end":700}` | `unknown`（无 `era`） | `[null,null]` | 不交换边界；仍可普通列表访问 |
| V10 | `{"raw":"示例确年 200","year":200}`（缺 `certainty`） | `unknown`（无 `era`） | `[null,null]` | 不推断为确年；数据校验报告 |
| V11 | `{"raw":"示例朝代","era":"示例朝代"}`（缺 `certainty`） | `dynasty` | `[null,null]` | 仅朝代；不进年份窗口 |
| V12 | `{"raw":"示例确年 200","certainty":"certain","year":0}` | `unknown`（无 `era`） | `[null,null]` | 年份 0 不是有效历史锚点；数据校验报告 |

### 9.1 跨窗口与去重断言

- V3 区间 `[700,750]` 在窗口 `[690,720]` 与 `[730,770]` 中**各出现一次**；这是区间相交，不是重复。两次都指向同一 `/works/{id}`。
- 同一窗口内若同时有 `person`/`place` 的多行连接，V3 仍只出现一次；`total` 按去重作品数计。
- 同一窗口翻页：第 1 页末与第 2 页首不重复；`total` 与拼接后的唯一 ID 数一致。
- 构造 `limit+1` 条同年/同朝代合成作品，验证第 2 页包含第 `limit+1` 条；构造超过 500 条的集合，验证第 501 条可达（T50/T51 验收）。
- 实物 `production_date` 为任意数值的作品，其 `chronology` 不受影响；窗口查询只读 `composition_date`。

### 9.2 原始纪年可追溯

每个向量的 `raw` 在展示函数中必须原样返回（或在其前添加精度限定，不得改写数字与纪年原文）；详情页必须能读取 `composition_date.raw`，且 `chronology` 不得覆盖或丢失它。

---

## 10. 数据核实前置与实施顺序（未执行，需单独批准）

### 10.1 必须先核实的样本问题

在 T20 运行基线或 T50 开始前，用隔离测试库执行只读统计（示例，字段名以实际 JSON 为准）：

```sql
-- 1. certainty 分布与缺失
SELECT composition_date->>'certainty' AS certainty, count(*)
FROM works GROUP BY 1 ORDER BY 1;

-- 2. year 类型与范围（含负数、0、非整数）
SELECT id, composition_date FROM works
WHERE composition_date->'year' IS NOT NULL
  AND json_typeof(composition_date->'year') <> 'number';

-- 3. range 边界与倒置（只比较两个数值边界，避免非数字转换报错）
SELECT id, composition_date FROM works
WHERE composition_date->>'certainty' = 'range'
  AND json_typeof(composition_date->'range_start') = 'number'
  AND json_typeof(composition_date->'range_end') = 'number'
  AND (composition_date->>'range_start')::numeric > (composition_date->>'range_end')::numeric;

-- 4. era 是否填充
SELECT count(*) FILTER (WHERE coalesce(composition_date->>'era','') = '') AS no_era,
       count(*) AS total
FROM works;

-- 5. raw 是否为空
SELECT id FROM works
WHERE coalesce(composition_date->>'raw','') = '';

-- 6. 年份是否落在所属朝代的起止范围内（只报告，不自动修正）
SELECT w.id, w.dynasty_id, w.composition_date, d.start_year, d.end_year
FROM works w JOIN dynasties d ON d.id = w.dynasty_id
WHERE json_typeof(w.composition_date->'year') = 'number'
  AND ((w.composition_date->>'year')::numeric < d.start_year
       OR (d.end_year IS NOT NULL
           AND (w.composition_date->>'year')::numeric > d.end_year));

-- 7. era 与所属朝代名称是否明显不一致（只报告；异名可能合法）
SELECT w.id, w.dynasty_id, w.composition_date->>'era' AS era, d.zh AS dynasty_zh
FROM works w JOIN dynasties d ON d.id = w.dynasty_id
WHERE coalesce(w.composition_date->>'era','') <> ''
  AND w.composition_date->>'era' <> d.zh;
```

> 上述 SQL 仅用于核实，不在本设计任务中执行；实际字段类型可能要求调整。第 6、7 项只报告异常，不自动修正：朝代起止年可能重叠，`era` 与朝代标准名也可能存在合法的异名。核实结果须记录在 T20/T50 的验收证据中。

### 10.2 实施顺序

1. **T20**：建立可复现的数据库基线，取得真实样本。
2. **样本核实**：确认 §3 的判定规则在真实数据上可执行，并完成 §10.1 的年份—朝代范围、`era`—朝代名称交叉检查；若出现未覆盖形态，先补充契约测试向量，再实现。
3. **（可选，需批准）数据规范化迁移**：只有在维护者批准、来源可追溯的情况下，才回填 `certainty`/`era`/`range_*` 或修正类型。**禁止批量正则解析 `raw` 猜年份，禁止用 `dynasty_id` 自动填 `era`**。
4. **T50**：实现窗口查询、`date_kind`、排序、去重、分页与响应 `chronology`。
5. **T51/T19**：按 §7 实现列表与三维展示；共用 T50 的窗口与排序结果。

本设计**不包含任何 Alembic 迁移**。若核实后必须修改数据库结构或批量改数据，按 AGENTS.md §8 权限分级另行提交方案并获得批准。

---

## 11. 决策记录（2026-12-09 维护者确认）

维护者同意按建议采纳以下六项决策，实施细则按 §11.1–§11.7 执行。本记录只冻结编年数据契约，**不构成 T50/T51/T19 的实施授权**；各任务仍按自身前置条件（真实样本核实、接口方案批准、迁移批准）单独确认后落地。

| 编号 | 事项 | 决策 | 影响 |
|------|------|------|------|
| Q1 | 五类日期判定 | **保持 T13 四值存储枚举不变，`dynasty` 作为响应派生第五类**（§11.1） | T50/T51/T19 |
| Q2 | 是否新增响应 `chronology` 块 | **新增派生只读块**（§11.2） | T50/OpenAPI/T21 |
| Q3 | 窗口参数与边界 | **`year_start`/`year_end` 全有或全无、闭区间、允许负年份、不夹紧**（§11.3） | T50/T51/T52 |
| Q4 | 待考/仅朝代的查询入口 | **新增可选 `date_kind` 精确筛选**（§11.4） | T50/T51 |
| Q5 | 排序键细化 | **朝代 → 类型等级 → 数值锚点/raw 码点 → ID，保留 `sort=id`**（§11.5） | T50/T51/T54 |
| Q6 | 展示优先级 | **`raw` 优先，结构化字段只作定位与补充**（§11.6） | T47/T51/T54 |

### 11.1 Q1 五类判定细则

- `composition_date.certainty` 继续只使用 T13 冻结的四个存储值：`certain`、`approximate`、`range`、`unknown`；**不得把 `dynasty` 写入存储枚举**。
- 响应派生 `kind` 按 §3.1 顺序判定：确年 → 约年 → 区间 → 只知朝代 → 待考。
- `dynasty` 只由非空 `era` 判定；**不从 `raw` 解析**、**不从 `dynasty_id` 自动填充**、不从 `dynasty_qualifier` 推断。`era` 缺失时保守归 `unknown`。
- 有效年份：JSON 整数（布尔值不算）或整数值浮点；负数允许；`0` 不作为有效历史锚点；字符串、`null`、非整数浮点无效。若未来采用天文纪年，须在数据核实阶段显式转换并记录依据。
- `approximate` 是点锚点，不加容差；若同时出现 `range_start/range_end`，忽略区间字段并记入数据校验。
- `range` 至少一个有效边界，允许单边开放；两边相等仍保持 `range`；`range_start > range_end` 不交换、不修补，按回退规则处理。
- 缺 `certainty` 或出现未识别值时不推断精度，按 `era` 有无回退到 `dynasty`/`unknown`。
- `dynasty_qualifier` 仅作展示，不参与任何日期计算。
- 本细则**不引入数据库迁移**；数据回填或类型修正属独立事项，须按 §10.2 另行批准。

### 11.2 Q2 响应 `chronology` 细则

- 在 `WorkSummary` 增加派生只读块，`WorkDetail` 继承；字段冻结为 `kind`、`start_year`、`end_year`。
- 默认值：`{"kind": "unknown", "start_year": null, "end_year": null}`；旧数据与旧客户端均可序列化。
- `certain`/`approximate`：`start_year = end_year = year`；`range`：`start_year`/`end_year` 可取 `null` 表示该侧无界；`dynasty`/`unknown`：两者均为 `null`。
- 由响应构建函数（`_work_summary` / `_work_detail`）从 `composition_date` 派生；`WorkDetail` 从摘要复制。**不新增数据库列、不做 Alembic 迁移**。
- `composition_date` 仍是唯一事实源；`chronology` 不复制 `raw`，不得覆盖或改写 `composition_date`。
- 旧客户端忽略未知字段；OpenAPI 与 `frontend/src/api/schema.ts` 由 T21/T50 重新生成，禁止手工修改生成产物。
- **SQL 与 Python 必须一致**：窗口筛选在 SQL 表达同一判定，响应构建用 Python 派生；T50 用 §9 同一组向量分别验证“SQL 命中集合”与“逐行派生结果”，不一致视为实现缺陷并停止验收。

### 11.3 Q3 窗口参数细则

- 参数冻结为 `year_start` / `year_end`：**全有或全无**，整数，允许负数（公元前），`year_start <= year_end`，相等表示单年窗口。
- 语义错误（只出现一个、起止倒置）返回 `400` 并指明参数；非整数类型由框架参数校验返回 `422`。
- 窗口为**闭区间**；命中条件为 `lower <= year_end AND upper >= year_start`。`certain`/`approximate` 是点区间；`range` 按存在边界形成闭区间或开放区间。
- **不夹紧、不回绕、不取约年容差、不取区间中点、不用朝代起止年兜底**；窗口超出数据范围返回合法空结果。
- `dynasty`/`unknown` 不参与任何年份窗口；通过 `date_kind`、朝代浏览与详情页访问。
- 窗口与 `dynasty`、`category`、`q`、`person`、`place`、`date_kind` 全部按 AND 组合。
- API 不接收 T10 的 `year` 定位参数；`year` 仍是 URL 定位状态，由 T51/T52 换算为窗口端点。T10 目前只接受正数 `year`，公元前作品使用朝代定位，不构造 `year=-…`。
- 分页与响应形态沿用 T13：不传 `page` 保留裸数组，传 `page` 返回 `{items, total, page, limit}`；`total` 为去重作品数，越界页返回空 `items` 且 `total` 正确。

### 11.4 Q4 `date_kind` 筛选细则

- 新增可选单值参数 `date_kind`，精确匹配五个派生类型之一：`certain`、`approximate`、`range`、`dynasty`、`unknown`。
- 非法枚举值返回 `422`；URL 侧非法值由 T27 在写请求前清除，不依赖 API 兜底。
- `date_kind` 与年份窗口按 AND 组合；`date_kind=unknown&year_start=…` 返回合法空结果，不报错。
- `date_kind=unknown` 作为 T50 “待考记录入口”；`date_kind=dynasty` 作为“仅朝代”入口。两者都可再叠加 `dynasty` 筛选。
- **暂不增加 `dated=true/false` 布尔参数**：当前五个精确值已覆盖入口需求；若后续确需“所有无数值锚点”的合并入口，须有 UI 证据再单独立项，避免提前扩大接口面。

### 11.5 Q5 排序细则

- 排序键冻结为：`Dynasty.sort_order ASC` → 类型等级（数值组 `0`、`dynasty` `1`、`unknown` `2`）→ 数值组按锚点升序（`certain`/`approximate` 用 `year`，`range` 用 `start_year`，缺失时用 `end_year`）→ 无数值组按 `raw` 的 Unicode 码点升序（缺失按空串）→ `Work.id ASC`。
- 同年作品按 `Work.id` 升序；数值组始终排在仅朝代/待考之前。
- `raw` 码点序是**确定性稳定序**，不声称中文音序或笔画序，也不引入新的排序依赖。若未来要中文排序，另立方案并评估依赖成本。
- 保留 T13 的 `sort=id` 兼容参数：仍施加窗口/类型筛选，排序回落到 `Work.id`。
- 排序必须与筛选键绑定，保证同一筛选 + 同一窗口 + 同一排序下跨页拼接无重复、无遗漏；SQL 层完成排序和分页后再构建摘要，不得“先全量统计再截断”。

### 11.6 Q6 展示细则

- `composition_date.raw` 非空时优先展示原文；结构化字段只负责定位、筛选和补充说明，不负责改写原文。
- **`raw` 优先不等于只显示 `raw`**：若原文没有表达 `kind` 的精度（例如 `raw` 只写年份而 `certainty=approximate`），展示时补“约”；原文已表达“约/区间/待考”时不重复添加。
- `raw` 缺失或为空时，按 `kind` 用本地化模板构造（“约 {year} 年”“{start}–{end}”“早于/晚于 {year}”“仅朝代”“待考”），**不得解析其它文本字段补年份**。
- 列表可压缩排版或截断 `raw`，但必须保留精度限定，并让完整原文可访问（详情页、标题或无障碍文本）；详情页必须完整显示 `raw` 与结构化解释。
- 公元前统一格式化为“公元前 N 年 / N BCE”，不显示负号；`raw` 已含“公元前”时不重复前缀。
- `dynasty_qualifier` 只作辅助文本；不得据此显示作品年份。
- 三维视图以 `[start_year, end_year]` 定位数值组作品，区间作品必须保留跨度；`dynasty`/`unknown` 没有合法轴位置，必须提供列表/侧栏等非轴访问路径。实物 `production_date` 不上作品时间轴。

### 11.7 实施约束

1. **SQL/Python 一致性**：T50 必须用 §9 向量同时验证窗口查询命中集合与 `chronology` 逐行派生结果；两者不一致不得进入 T51。
2. **交叉数据检查**：T20/T50 除 §10.1 的基础统计外，还须核对“`composition_date.year` 是否落在所属朝代起止范围内”和“`era` 与所属朝代名称是否明显不一致”。只报告异常，不自动修正；朝代重叠与合法异名由人工判断。
3. **年份 0**：保持无效锚点；若真实数据采用天文纪年，须显式转换并记录依据，不能在读取时猜测。
4. **不扩大到实物**：`ObjectSummary` 暂不增加 `chronology`；实物 `production_date` 继续只用于实物详情。确有实物编年需求时另立契约。
5. **无结构变更**：T15 本身不做数据库迁移、不加数据库约束、不改生产结构；任何回填或类型修正按 §10.2 单独审批。

---

## 12. 风险与回滚

| 风险 | 缓解 |
|------|------|
| 真实数据不符合冻结键集，规则空转 | §10 先核实；无法识别时保守回退 `dynasty`/`unknown`，仍可访问；迁移另行批准 |
| SQL 窗口筛选与 Python `chronology` 派生漂移 | §11.7 用同一组测试向量双向验证；不一致视为实现缺陷，停止验收 |
| 把约年/区间显示成确年，误导年代判断 | §3 判定顺序 + §7 文案限定 + §9 测试向量；列表/详情共用格式化函数 |
| 区间作品跨窗口出现被误认为重复 | 明确“同一响应内去重、跨窗口按相交合法出现”；暴露 `kind` 与区间；详情 URL 稳定 |
| `era` 与 `dynasty_id` 混用，导致待考不可表示 | 只用 `era` 判定“只知朝代”；不从 `dynasty_id` 自动填充；数据迁移需人工核实 |
| 排序使用数据库区域排序导致环境不一致 | `raw` 按 Unicode 码点，`Work.id` 最终兜底；不声称中文音序 |
| JSON 派生查询性能未知 | 当前语料约 180+ 作品（test_api.py:56），先实测；有证据再议索引/生成列，不提前迁移 |
| 新增字段/参数造成兼容问题 | 全部可选、带默认；不传 `page` 保留裸数组；revert 即恢复现有形态 |
| 公元前 URL 定位受 T10 限制 | API 支持负年份；T52 对公元前改用朝代定位；如需 URL 支持另修订 T10 |

**回滚方案**：本任务只新增设计文档，无代码、无迁移、无部署。后续实施若拆分落地：新增查询参数与响应字段全部可选且有默认值，回滚只需移除新参数/字段的读取与派生，现有 `/api/works` 与 `CataloguePage` 行为不变；数据库不因 T15 发生结构变更。

---

## 13. 验收走查（任务卡三条款）

| 验收条款 | 本设计的证据 |
|----------|--------------|
| 每类日期有测试样例 | §9 V1–V12 覆盖确年、约年、区间（含开放）、只知朝代、待考、缺 `certainty`、无效类型、倒置区间、年份 0 |
| 原始纪年可追溯 | §7.1 `raw` 优先展示；§9.2 原样保留；`composition_date` 仍是唯一事实源，`chronology` 不覆盖它 |
| 跨窗口作品可访问且不会无故重复 | §5.2 区间相交；§6.2 同一响应内按 ID 去重、跨窗口合法重叠；§9.1 跨窗口/分页/去重断言 |
| 不臆造日期 | §2 禁止旁支反推；§3 缺 `certainty` 不推断、无效区间不交换、年份 0 不锚定；§7 无 `raw` 时只按结构化字段构造 |
| 区分作品与实物年代 | §2 表格与 §8 最后一行；窗口/排序只读 `Work.composition_date` |
