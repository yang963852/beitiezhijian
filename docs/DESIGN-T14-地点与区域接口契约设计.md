# T14 地点与区域接口契约设计

> **任务状态**：设计完成，决策已确认（2026-12-09，见 §9）。
> **前置条件**：T07 OpenAPI 与后端能力审计、T10 状态归属与 URL 参数设计。
> **关联文件**：`B/app/models.py`、`B/app/schemas.py`、`B/app/main.py`

---

## 1. 现状核实（T07 基线复核 + 本设计重读证据）

### 1.1 现有端点与响应模型

| 端点 | 响应模型 | 已支持的筛选 |
|------|----------|--------------|
| `GET /api/places` | `PlaceSummary[]` | `province`、`kind`、`q`、`limit` 无（全量返回，main.py:405-420） |
| `GET /api/places/{place_id}` | `PlaceDetail` | 仅 place_id；内嵌 `objects` + `object_count`（main.py:423-429） |
| `GET /api/places/{place_id}/objects` | `ObjectSummary[]` | 仅 place_id |

### 1.2 字段实况（models.py / schemas.py 核实）

**Place 模型**（models.py:261-291）：`id`、`name_zh/en`、`historical_name`、`kind`（CHECK 约束：`institution`/`historical-site`/`district`/`city`/`region`）、**`province`（Text 可空，无 city 列）**、`longitude/latitude`（Numeric(10,6) 可空，CHECK 约束要求全有或全无）、`coordinate_meta`（JSONB 自由字典，注释声明键 crs/precision/method/verification/notes/sourceRefs）、`notes_zh/en`。

**PlaceSummary**（schemas.py:124-131）：id、name_zh/en、kind、province、longitude、latitude。**无 city、无 object_count、无坐标核实状态**——三项均为本设计补齐的契约。

**PlaceDetail**（schemas.py:198-206）：加 historical_name、coordinate_meta、notes、`object_count`（口径：现藏实物行数，`objects.collection_place_id = place.id`，T13 §5 已冻结）、objects[]、sources。

### 1.3 现设计与差距（T14 要补的契约）

| 缺口 | 证据 | 归属 |
|------|------|------|
| 无城市筛选：T10 已定义 URL `city` 参数（中文名），后端无对应列无对应参数 | main.py:405-420 仅 province | 本设计 §2、§3 |
| 无区域选项接口：省市下拉（T32/T36）无处取数据 | 无 `/api/regions` 端点 | 本设计 §3 |
| `PlaceSummary.object_count` 缺失：列表页要显示"已收录 N 件实物"（T33），现只能逐条请求详情 | schemas.py:124-131 | 本设计 §4 |
| 无范围查询：T10 已定义 `bounds` URL 参数，T34 无后端契约 | 无 bbox 参数 | 本设计 §5 |
| 坐标核实状态无稳定契约：MapPage 无坐标地点一律标"二手来源"（MapPage.tsx:104-111），coordinate_meta 为自由字典，前端无法依赖 | MapPage.tsx:109 固定渲染 | 本设计 §4.3 |
| kind 枚举含 `'city'` 但 labels.ts 未收录该值（labels.ts:10-14 只映 institution/historical-site/district）——**指"地点本身是城市"**，与"所属城市"是两个概念 | models.py:266、labels.ts:10-14 | 本设计 §2 |

### 1.4 数据可核实性声明

本环境 PostgreSQL 不可达（127.0.0.1:5432 拒绝连接），以下**未验证**，待 T20 运行基线或 T31 数据核实后复核：

- 迁移语料中省份取值集合（测试仅断言 `len(places) >= 60`、有坐标者 `== 39`，test_api.py:124-130）
- `coordinate_meta` 实际键值与 `verification` 填充情况
- 是否存在跨省同名地点实例（契约按"存在"设计，不依赖其存在）

---

## 2. 城市归属：类型 city 与所属城市的区分（实施步骤 1）

**两个概念严格分离，接口不得混用**：

| 概念 | 载体 | 语义 | 契约 |
|------|------|------|------|
| 地点类型 `kind='city'` | `Place.kind` 现有枚举值 | 该地点记录本身是一个城市（如作为行政区划的城市遗存聚合点） | 继续作为筛选/标签值；labels.ts 由 T36 补 'city'/'region' 文案 |
| 所属城市 `city` | **新增可空字段**（本设计冻结形态） | 收藏机构/遗址所在的城市一级行政区 | 可空；缺省 `null`；**不得由浏览器定位或地名推测反推**（验收条款） |

**城市字段的数据来源**：places 当前无 city 列——行政区归属属 T31（行政区数据补充）的拆分条件，其前置是"数据来源和必要迁移获批准"。T14 只冻结契约形态：**`city` 为可选响应字段 + 可选查询参数，数据由 T31 按已核实来源补齐**；T31 之前城市列表为空（§3.2），前端省市级联只到省一级。禁止在本契约中预设任何城市值。

---

## 3. 区域选项接口（省市选择共用，T32 依赖）

### 3.1 端点契约

```
GET /api/regions
→
{
  "provinces": ["上海", "吉林", "陕西"],        # 去重非空 Province，按中文排序
  "cities": {                                   # 键为省份名，值按中文排序
    "陕西": ["西安", "宝鸡"]
  }
}
```

- **单一权威端点**：省市选项一次返回，省市区级联（T36）为一次请求而非两次；数据量小（已收录地点派生的去重集合，量级 <100），不引入缓存层（YAGNI）。
- 全部**从已收录地点数据派生**：`provinces = SELECT DISTINCT province FROM places WHERE province IS NOT NULL`；`cities` 同理取 `city` 列（`WHERE city IS NOT NULL GROUP BY province, city`）。选项是"我们有什么"的镜像，不是行政区划全集——**不提供全国省市平台**（任务卡非目标）。
- 无省数据的地点（`province IS NULL`）不进选项，但地点本身**仍出现在地点列表**（§6.1）。

### 3.2 旧数据兼容

T31 补齐 city 列之前：`cities` 为空对象 `{}`（或按实施确认返回 `{"provinces": [...], "cities": null}` 一并兼容）。前端省选择可用、市选择不可用/隐藏。**选项接口不因缺城市数据而 4xx**。

---

## 4. 地点摘要契约（PlaceSummary 扩充，T33 依赖）

```
PlaceSummary（新增字段，全部可选、带默认，旧生成类型重生成后兼容）:
  city: Optional[str] = None              # 所属城市（§2）
  object_count: int = 0                   # 该地点现藏实物数（§4.1）
  coords_state: "institution"|"secondary"|"unknown" = "unknown"   # §4.3
```

### 4.1 object_count 统计口径（冻结，与 T13 §5 同源）

- 口径：现藏关系 `objects.collection_place_id = place.id` 的**实物行数**（按 object.id 去重，与 PlaceDetail.object_count 同源同值）。
- **实现禁止 N+1**：一次 `GROUP BY collection_place_id` 批量回填全部摘要行；空馆藏地点计 0，不隐藏行。
- 摘要数字与详情 `object_count` 相等是 T33 验收条款；多作品同地不按作品压缩。

### 4.2 坐标系契约（冻结）

- 存储坐标系为 **WGS84**（十进制度，`Numeric(10,6)`），与现有前端适配层约定一致（types.ts:5、tianditu.ts:66-69：天地图 CGCS2000 与 WGS84 厘米级兼容，不做 datum 变换）。
- `longitude/latitude` 全有或全无（CHECK 约束已有，models.py:269-275），**不做任何插值补点**。
- 范围查询（§5）在同一坐标系内比较，**不引入空间数据库、不做 CRS 转换**。
- `coordinate_meta.crs` 若存在记录实际坐标系；实现以存储值为准，缺失按 WGS84 处理并在详情页展示时降级说明。

### 4.3 坐标核实状态派生

`coordinate_meta` 保持自由 JSON（溯源详情，详情页原样展示），摘要侧冻结**派生枚举**：

```
coords_state:
  institution  # coordinate_meta.verification 表明机构核实
  secondary    # 二手来源/未机构核实（现状 UI 有坐标即标"二手来源"的既有行为）
  unknown      # 缺坐标 或 verification 缺失/无法识别
```

- 服务端从 `coordinate_meta.verification` 派生，**枚举键与派生规则冻结**；语料实际填充情况未验证（§1.4），派生规则须对缺失值回退 `secondary`（保守标注，不冒充机构核实）。
- UI 标签映射与"缺坐标地点仍可访问"的展示分离：坐标缺失的地点 `coords_state="unknown"`，列表行**仍渲染**（不灰化、不移除），地图标记不绘制（AtlasMap.tsx:32-39 已按坐标过滤，符合）。

---

## 5. 范围查询接口（矩形西南东北，T34 依赖）

### 5.1 参数契约

```
GET /api/places?west=<经度>&south=<纬度>&east=<经度>&north=<纬度>
  west:  float [-180, 180]   # 西南角
  south: float [-90,  90]    # 西南角
  east:  float [-180, 180]   # 东北角
  north: float [-90,  90]    # 东北角
```

四个参数全部可选、**全有或全无**：出现任一而其余缺失/越界 → **400 + 明确错误信息**（AGENTS.md 异常处理条款：后端不得静默吞错）；四个全缺 → 不施加边界条件（现有请求形态零改动）。

**包含边界**：`west <= longitude <= east AND south <= latitude <= north`（边界点计入）。无坐标地点在范围查询下**排除**（坐标未知无法判定在界内外）。

### 5.2 与省市/类型/关键词的组合

范围与 `province`/`city`/`kind`/`q` 按 **AND** 组合（T10 §3.1：`province=陕西&bounds=…` 先筛省再筛矩形）。省市与范围同时存在时省市仍生效——范围只是附加收窄，条件冲突（省筛掉的地点不在界内）不报错，AND 语义自明。

### 5.3 URL 侧对应（T10 已定，本设计只对齐）

T10 冻结 URL 参数 `bounds=w,s,e,n`（逗号分隔 4 个有限数）；API 侧为四个命名参数。**转换发生在 T27 参数工具**：读 URL `bounds` 拆四值写入请求，非法（四值不完整/非有限数）按 T10 §6 删除该参数。API 400 是最后防线，URL 侧不产出 400。

---

## 6. 特殊行为定义（实施步骤 4）

### 6.1 无坐标地点

- 普通列表（`GET /api/places` 无范围参数）：**照常返回**，含 `coords_state="unknown"`——列表可访问（验收条款）。
- 范围查询：排除（无坐标无法判定）。
- 地图：AtlasMap 已过滤不绘制；无坐标≠不可发现，列表行仍链接 `/places/:id`（现状 MapPage.tsx:119-124 保留，本设计确认其继续有效）。

### 6.2 空范围与零结果

- `GET /api/places?west=…&…` 矩形内无地点 → **返回空数组（合法空态）**，不报错；前端空态组件回显当前条件（T10 §9.2 统一空态，不另造区域专属空态）。
- 全部筛选（省市+范围+类型+关键词）叠加后无结果 → 同上。

### 6.3 同名地点

- **永不按名称去重/合并**：响应按稳定 `id` 保序返回；前端列表行以 `id` 为 key（MapPage.tsx:94 现状符合，契约确认）。
- 跨省同名实例在未来 T31 数据核实后可定居：两句前列省份标签（§4 已有 province），UI 以 id 区分。契约不预设实例存在（§1.4）。

---

## 7. 缺失值与回退

| 场景 | 契约 |
|------|------|
| city 列未补齐（T31 前） | `city: null`；regions.cities 为空；筛选传 city 不返回该地点（空结果而非报错） |
| province 为 null | 地点照常出现，不进 provinces 选项，不参与省筛选 |
| coordinate_meta 缺失 | coords_state="unknown"（有坐标但未核实→secondary 的保守注记见 §4.3） |
| object_count 为 0 | 照常返回 0，不隐藏行（T33 验收） |
| 老客户端请求（仅 province/kind/q） | 现有形态零改动；新增字段默认值填充后序列化 |
| bounds 四值不完整 | API 400（命名参数侧）；URL 侧 T27 提前删除，不到达 API |
| 同名地点 | 按 id 各自一条，永不合并（§6.3） |
| regions 请求（含数据未补齐态） | 200 + provinces/cities，绝不 4xx（§3.2） |

---

## 8. 验收走查（任务卡三条款）

### 8.1 按稳定 ID 区分同名地点

```
GET /api/places?province=陕西&q=碑林
→ 两条同名记录：{id: "place-xian-beilin-museum", ...}、{id: "place-xian-…", ...}   # 假想实例
→ 前端行 key 用 id；两行各自 `/places/:id` 直达；不出现"已合并同名地点"
```

### 8.2 无坐标地点仍可在普通列表访问

```
GET /api/places → 含 longitude=null 的地点，coords_state="unknown"
→ 列表行渲染（名称/类型/省份正常），无坐标标签，链接详情可达
→ GET /api/places?west=…&south=…&east=…&north=… → 无坐标地点不在结果
```

### 8.3 不依赖浏览器猜测行政区

```
前端：无任何代码以 navigator.geolocation 结果写入 province/city 参数
GET /api/regions → 选项全部来自已收录地点的 province/city 列派生
→ 浏览器定位（按 T41 的独立批准方案）只用于视野定位省市 dropdown 的数据源始终是 regions 端点
```

---

## 9. 决策记录（2026-12-09 维护者确认）

维护者同意按建议采纳以下五项决策，实施细则按 §9.1–§9.5 执行。本记录**只冻结接口契约**，不构成 T31/T32/T33/T34 的实施授权——各任务仍按自身前置条件（数据来源与迁移批准、接口方案批准）单独确认后落地。

| 编号 | 事项 | 决策 | 影响 |
|------|------|------|------|
| Q1 | 区域选项端点形态 | **单端点 `GET /api/regions`**（§9.1）——provinces+cities 一次返回，全部从已收录地点派生 | T32/T36 |
| Q2 | PlaceSummary 新增字段集 | **city + object_count + coords_state 三字段**（§9.2）——可选带默认，服务端派生，本设计不引入迁移 | T33/T36/T48 |
| Q3 | 范围查询参数与边界 | **west/south/east/north 四命名参数，包含边界**（§9.3）——全有或全无，违例 400 | T34/T42 |
| Q4 | object_count 计算策略 | **单次 GROUP BY 批量回填**（§9.4）——同源同值，禁止逐地点 count | T33 |
| Q5 | 坐标核实状态 | **派生枚举 institution/secondary/unknown**（§9.5）——缺失保守回退，不污染列表可用性 | T36/T48/T68 |

### 9.1 Q1 区域选项细则

- 响应形态冻结：`{"provinces": string[], "cities": {"<省名>": string[]}}`，字段名不再议。
- `provinces` = 非空 `province` 去重后按中文排序；`cities` 的键为省名，值为该省非空 `city` 去重后按中文排序。两者均从 places 表派生，是“已收录”的镜像，不是行政区划全集。
- 省市级联由一次请求完成，不拆两个端点、不引入缓存层（选项量级 <100 行，YAGNI）。
- city 列（T31）补齐前，`cities` 返回空对象 `{}`（不是 `null`，前端遍历安全）；接口永远 200，不以缺数据报错。
- 无省数据的地点不进选项，但仍出现在地点列表（§6.1）。
- 前端不得以浏览器定位结果写入 `province`/`city` 筛选；定位只影响视野（T41 独立方案，§8.3）。

### 9.2 Q2 摘要字段细则

- 三字段全部可选、带默认：`city: Optional[str] = None`、`object_count: int = 0`、`coords_state: "institution"|"secondary"|"unknown" = "unknown"`。
- **无 Alembic 迁移**：`city` 在响应层为可空字段；其列结构与数据补齐属 T31，须“数据来源和必要迁移获批准”后另行实施。
- `object_count` 与 `PlaceDetail.object_count` 同源同值（§9.4），两处共用同一口径。
- `coordinate_meta` 保持自由字典，详情页原样展示；摘要只暴露派生枚举（§9.5）。
- 旧生成类型重生成后兼容：新增字段有默认值，旧客户端按未知字段忽略。

### 9.3 Q3 范围查询细则

- 四个参数均为浮点、各自校验：经度 ∈ [-180, 180]，纬度 ∈ [-90, 90]。
- **全有或全无**：任一参数出现而其余缺失 → 400，错误信息指明缺失参数；四个全缺 → 不施加边界条件（现有请求零改动）。
- **包含边界**：`west <= longitude <= east AND south <= latitude <= north`（边界点计入）。
- 另校验 `west <= east`、`south <= north`；v1 不支持跨 180° 经线回绕（中国语料无此需求），违反 → 400。
- 与 `province`/`city`/`kind`/`q` 按 AND 组合；省市与范围同时存在时省市仍生效。
- 无坐标地点在范围查询中排除；矩形内无结果返回 `[]`（合法空态，§6.2）。
- URL 侧 `bounds=w,s,e,n`（T10）仅作前端契约，由 T27 拆写四参数；非法 bounds 在 URL 侧清理，不依赖 API 400 兜底。

### 9.4 Q4 统计计算细则

- 列表摘要的 `object_count` 由**单次 `GROUP BY objects.collection_place_id`** 批量回填，按 object.id 去重；禁止逐地点 count（N+1）。
- 口径同 T13 §5：现藏关系 `collection_place_id = place.id` 的实物行数；多作品同地不按作品压缩；空馆藏计 0 且保留行。
- 摘要数字必须等于详情 `object_count`（T33 验收），两处共用同一查询函数，不复制口径实现。

### 9.5 Q5 坐标核实状态细则

- 派生规则：有坐标且 `coordinate_meta.verification` 表明机构核实 → `institution`；有坐标但 verification 缺失/非机构核实 → `secondary`；无坐标或无 coordinate_meta → `unknown`。
- verification 的实际取值未核实（§1.4）：判定函数须对缺失与未知取值**保守回退 `secondary`**，绝不冒充机构核实；真实取值映射在 T31 数据核实后补齐，枚举与回退方向不变。
- **判定谓词属临时冻结**：本文档冻结枚举值与回退方向，不冻结 verification 字段内部取值的匹配规则；`institution` 判定谓词在 T33/T36 实施前，须先查看真实样本（T20 运行基线或 T31 数据核实时取得）再定。
- **语义说明**：数据库 CHECK 约束保证“有坐标必有 coordinate_meta”，因此 `unknown` 实际等价于“无坐标”；保留三值全集使前端分支全量（无需处理 null），无坐标时核实状态恒为 `unknown`。
- `unknown` 地点普通列表照常渲染、详情可达；地图标记按坐标过滤不绘制（现状行为冻结）。
- UI 标签映射（T36/T48）不得把 `secondary` 渲染为“已核实”。
- **实施顺序建议**：T20（数据库实况）→ T31（数据核实与必要迁移）→ T32–T34（端点）；`coords_state` 的 UI 展示（T36/T48）不得早于数据验证。契约冻结不必等数据。

---

## 10. 风险与回滚

| 风险 | 缓解 |
|------|------|
| city 列补齐前契约空转（city 恒 null） | 契约按"存在"定义、空态按"缺失"处理，前端省市级联可降级到省一级（§3.2） |
| object_count 多表关联重计 | 按 object.id 去重；摘要与详情同源同值（T33 核验） |
| bounds 经纬度互换/越界错位 | 四参数各自范围校验 + 400；T27 URL 侧提前清理 |
| coordinate_meta 自由字典派生规则脆弱 | 派生只读 `verification` 键、缺失保守回退；实施前以真实样本核实判定谓词（§9.5）；详情页保留原字典完整展示 |
| 契约先行与实施分离导致漂移 | 实施顺序 T20→T31→T32–T34，各自卡前置；本设计字段名冻结，实施不改契约（§9.5） |

**回滚方案**：契约文档先行，实施落在 T31（数据迁移）、T32/T33/T34（后端端点）后端 PR——新增参数/字段全部可选且缺省兼容，revert 即恢复现有参数集与响应形态；无 Alembic 变更由本设计引入（city 列迁移属 T31 独立审批范围）。

## 11. T31–T34 实施记录（2026-12-09）

- **T31**：`places.city` 可空列 + `ix_places_city` 索引，迁移 `t31_place_city`。没有可追溯的行政区来源，故**不写入任何城市值**；既有行与 ID 不变，`city=NULL` 即显式未知。`alembic upgrade head --sql` 与降级 SQL 均可生成；真实隔离库升级/回退未执行（本机无 PostgreSQL）。
- **T32**：`GET /api/regions` 从 places 派生去重排序的 `provinces` 与按省分组的 `cities`；city 未补录时 `cities={}` 且始终 200。`GET /api/places` 新增可选 `city`，与 province/kind/q AND 组合；旧请求零改动。
- **T33**：`PlaceSummary` 增加 `object_count` 与 `coords_state`。`object_count` 用单次 `GROUP BY objects.collection_place_id` 批量回填，空结果跳过统计查询；详情沿用 `len(objects)`，两处同口径。`coords_state` 保守派生：无坐标 → `unknown`；`coordinate_meta.verification` 仅命中机构核实白名单 → `institution`；其余（含缺失/未知取值）→ `secondary`。
- **T34**：`GET /api/places` 接受 `west/south/east/north` 四个可选浮点；全缺不筛选，任一缺失/越界/逆序 → 400；闭区间比较，无坐标地点排除；与省市/类型/关键词 AND。
- **证据**：`backend/tests/test_places_contract.py` 18 项无需数据库测试（模型、派生、批量 SQL、区域选项、城市接线、范围校验与 SQL、内嵌摘要）；`backend/tests/test_api.py` 增加集成用例但本环境全部跳过。前端 OpenAPI 已重新生成（14 条路径，places 参数含 west/south/east/north）。
- **审查修复**：`/api/objects` 与实物详情内嵌的 `collection_place` 也经 `_place_summary` 回填同一批量计数与坐标状态；`coordinate_meta` 非字典时保守返回 `secondary`，不再导致列表 500。
- **未验证**：真实 PostgreSQL 上的迁移升级/回退、city 数据补录、批量统计与矩形查询的真实语料结果。以上不得以跳过计为通过。
