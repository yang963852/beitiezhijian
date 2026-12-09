# T13 作品与实物接口契约设计

> **任务状态**：设计完成，待维护者确认。
> **前置条件**：T07 OpenAPI 与后端能力审计、T08 需求差距矩阵。
> **关联文件**：`B/app/schemas.py`、`B/app/main.py`、`F/openapi.json`

---

## 1. 现状核实（T07 基线复核 + 本设计重读证据）

### 1.1 现有端点与响应模型

| 端点 | 响应模型 | 已支持的筛选 |
|------|----------|--------------|
| `GET /api/works` | `WorkSummary[]` | `dynasty`、`category`(bei/tie)、`q`、`limit`(1–500) |
| `GET /api/works/{work_id}` | `WorkDetail` | 仅 `work_id` |
| `GET /api/objects` | `ObjectSummary[]` | `work_id`、`object_type`、`place_id`、`survival`、`q` |
| `GET /api/objects/{object_id}` | `ObjectDetail` | 仅 `object_id` |
| `GET /api/places/{place_id}` | `PlaceDetail`（含 `objects: ObjectSummary[]`、`object_count`） | 地点详情内嵌 | ⚠ 见 §1.3 |
| `GET /api/places/{place_id}/objects` | `ObjectSummary[]` | 现藏实物直通 |

### 1.2 字段实况（schemas.py 核实）

**WorkSummary**（列表项）：id、title_zh/en、study_category、dynasty_id、dynasty_qualifier、composition_date(JSON dict)、script、**object_count、surviving_object_count**（已存在但口径未定义）。

**WorkDetail**：加 aliases、background_zh/en、**guide_zh/en**（导读已存在）、review_state、notes_zh/en、**attributions[]**（role/name/certainty）、claims[]、sources[]。

**ObjectSummary**：work_id、object_type、title、production_date、catalog_number、survival_status、collection_kind、collection_place(PlaceSummary)。

**ObjectDetail**：加 dimensions_raw、provenance_events[]、relationships[]、media[]、claims、sources。

**Attribution**：role、name_zh/en、person_id、**certainty**、note_zh/en。

### 1.3 现设计与差距（T13 要补的契约）

| 缺口 | 证据 | 归属 |
|------|------|------|
| works 无 `person`/`place` 筛选（任务卡要求书家、地点筛选） | main.py:321-346 仅 dynasty/category/q | 本设计 §3 |
| works 无分页：`/:limit` 截断前取全量，limit 上限 500 | main.py:346 | 本设计 §4 |
| 排序按 `Dynasty.sort_order, Work.id`——**按 ID 排序非按年代**（T08 已知，T51 修列表但契约未冻结） | main.py:337 | 本设计 §4 稳定次序 |
| `object_count`/`surviving_object_count` 语义未定义（现存拓本被误标"石"即因此） | schemas.py:146-147 无注释 | 本设计 §5 统计口径 |
| `composition_date` 异构 JSON 块前端自行取 `year`/`raw` 展示 | CataloguePage.tsx:21-27 | 本设计 §6 年代契约 |
| guides 已有字段但无回退约定（zh 无 en 无时的行为） | schemas.py:155-156 可空 | 本设计 §7 |
| 署名 certainty 枚举未冻结，UI 无法渲染确定度 | schemas.py:64 | 本设计 §6.3 |
| `GET /api/places/{id}/objects` 是列表形态的直通——与 works 筛选在地点维度不一致（place 筛选走 objects 端点而非 works） | main.py:432 | 本设计 §3.2 地点口径 |

---

## 2. 实体边界与接口分工

**作品（Work）**：知识单位——标题、朝代、书体、创作年代、导读、署名考证。一件作品对应多条实物。

**实物（Object）**：物理载体——对象类型、尺寸、存世状态、现藏地、流传事件、图像。一件作品对应多实物是常态。

**接口分工**：
- `/api/works*`：作品的检索/阅读。**作品去重**——列表中一件作品只出现一次。
- `/api/objects*`：实物的检索/阅读。按 work_id 收窄时返回该作品的全部实物。
- 地点维度（按现藏地筛作品）走 works 的新 `place` 参数（§3.2），**不**走 objects——作品列表的动能保持单端点聚合。

---

## 3. 筛选参数设计

### 3.1 `GET /api/works` 扩充参数

```python
GET /api/works?
  dynasty=<dynasty_id>&     # 现有：按朝代筛选
  category=<bei|tie>&       # 现有：碑/帖
  person=<person_id>&       # 新增：署名归属（attributions.role 任意角色，person_id 非空）
  place=<place_id>&         # 新增：该实物现藏于 place（经 objects.collection_place_id）
  q=<text>&                 # 现有：检索
  page=<n>&                 # 新增：页码（默认 1）
  limit=<n>&                # 现有：每页数（默认 100，上限 500 不变）
```

**有效组合**：多条件 AND 语义。`person` 匹配作品挂有该人物任一署名（书写者/撰文者等，按 role 区分由详情页呈现）。`place` 匹配作品**任一实物**的现藏地（§5.2 统计口径对作品行成立）。

**新增参数全部可选且缺省兼容**：不带 `person`/`place`/`page` 的现有请求形态不动。

### 3.2 地点筛选口径（关键决策）

作品聚合"按地点"时，一件作品关联多件实物时出现在多个地点。**作品列表按作品去重**，每件作品呈现一次，其 `object_count`/`surviving_object_count` 为全作品统计（不受筛选收窄影响），并加 `collections: PlaceSummary[]`（该作品现存地点集合，供详情页/地图预览使用）。

> `object_count` 是否随 `place` 筛选收窄是契约决策：**建议不收窄**（作品是知识单位，筛选条件定位到"哪些作品在该点有实物"，但作品级统计是作品自身的真值）。若收窄，与 §5 口径一致但含义改变，两种语义在 UI 上可区分（列表行总数 vs 该地数量）。建议不收窄，UI 显示"收录于 N 地"时从 `collections` 长度取。

### 3.3 `GET /api/objects` 保持现状

objects 端点已是四筛选 + `q`，**作为作品列表的补充查询入口**（如按实物类型检索）。works 新增 `place` 不与之冲突——works.place 筛作品，objects.place_id 筛实物。

---

## 4. 分页与稳定排序

### 4.1 分页契约

```
GET /api/works?page=3&limit=50
→
{
  "items": WorkSummary[],      # 50 条
  "total": 1023,               # 满足筛选的作品总数
  "page": 3,                   # 回显
  "limit": 50                  # 回显
}
```

**响应形态变更的兼容方案**：现有客户端期待 `WorkSummary[]` 裸数组。契约采用**两形态兼容**——不传 `page` 时保持裸数组（现有客户端零改动）；传 `page` 时返回分页信封。FastAPI 用 `response_model_union` 形态不可行（Pydantic 序列化数组 vs 对象需二选一），落地用 `page is None` 分支返回两种类型，T21 生成类型时前端 `useWorks` 按 `page` 参数选择解析。信封形态字段名冻结：`items/total/page/limit`。

### 4.2 稳定排序

排序键冻结为：**朝代 `sort_order` → 年代窗口内作品按 `composition_date` 年升 → 同年作品按 id 升**。现状 `Work.id` 在同朝代同年内才是有效次序；赤贫年代（`composition_date` 无法解析出年）按 `raw` 原文字典序排在年代组末尾，T15 的年代结论落地后此键在 `composition_date` 契约内闭环。

**跨页稳定**：分页键必须包含**全部筛选参数**（T10 §5 查询键规范的前端侧对应物——后端排序是稳定的，前端查询键是和它对齐的另一半）。

---

## 5. 统计口径（关键知识语义冻结）

| 字段 | 口径 | 禁止 |
|------|------|------|
| `object_count` | 该作品在库实物的**行数**（按 object.id 去重） | 不按作品数替代——多实物计多件 |
| `surviving_object_count` | `survival_status` 非空非"佚失"之实物行数（存世载体） | **不**渲染为"存世原石"——拓本/墨迹均计存世，载体类型由 details/，创作-实物的载体区分归 ObjectDetail |
| `PlaceDetail.object_count` | 该地点现藏实物行数（objects.collection_place_id = place.id） | 不按作品计——同地多作品同地作品不压缩 |

**主列表行为**：作品行显示 `surviving_object_count/object_count`（中性数字），**UI 不做载体断言**——仅拓本时不得出现"存世原石"字样（T45 验收）。

---

## 6. 年代与署名契约

### 6.1 `composition_date` JSON 契约

异构块冻结为以下键的并集（缺键=该维度未知）：

```json
{
  "year": 185,           // 确年：公元年（可空）
  "era": "东汉",          // 朝代名原文
  "raw": "东汉185年",     // 原始纪年原文（不可空——溯源锚点）
  "certainty": "certain", // certain|approximate|range|unknown
  "range_start": null,    // certainty=range 时的下限（可空）
  "range_end": null       // certainty=range 时的上限（可空）
}
```

**前端展示规则**：`certainty=uncertain`（缺省）且 `raw` 存在 → 展示 `raw` 原文不展示 `year`；`year` 存在且 `certainty=certain` → 展示数字；`range` → 展示区间。**永不构造不存在的年份**。

### 6.2 署名确定度 `Attribution.certainty` 枚举

以数据库 CHECK 四值为准（T16 D1 更正）：`documented`（有据署名）| `approximate`（大致署名）| `disputed`（争议署名）| `unknown`（署名待考）。UI 以 tag 呈现；`disputed`/`unknown` 可以链接人物页，但必须带确定度标签，人物页展示原始角色，不渲染成确证。未识别值原样保留并按 `unknown` 处理，不得冒充 `documented`。

### 1.3 升级叙述

原 §1.3 为差距表，本节为现有响应的展示推荐（供前端 T45/T47 复用）：

**WorkCard**（列表行）展示 `title_zh` + `title_en` + `script` + `surviving/总数` + 年代（§6.1 规则）；**导读**（guide_zh/en）在详情页按 locale 回退展示，无双语时单语明文展示不渲染占位；**署名**在详情页以列表呈现（role → name → certainty tag），`person_id` 非空链接 `/persons/:id`；**来源**（sources）全列表展示，url 可点击，`accessed_at` 展示访问日期。

---

## 7. 缺失值与回退

| 场景 | 契约 |
|------|------|
| 无英译 `title_en` null | UI 仅展示中文，不渲染占位空块 |
| `guide_en` null 而 `guide_zh` 存在 | 英文界面展示中文原文 + 缺译说明标签（i18n 键 `guideMissingEn`） |
| sources 缺失（作品无文献来源） | 详情页不渲染来源节，不显示"暂无来源"——来源是证据不是必填段 |
| claims 空 | 同上不渲染考证节 |
| 实物无坐标但为现藏地 | 详情页不渲染坐标，列表行不渲染坐标标签（T14 坐标契约与 T36 列表提示独立处理） |
| 老客户端请求无 `page` | 裸数组形态（§4.1） |
| `page` 越界（>total/limit） | 返回空 items，total 正确——不报错、不回绕 |

---

## 8. 四类验证示例（任务卡验收要求）

### 8.1 一作多物

《曹全碑》（work: cao-quan-bei）对应多件拓本（objects: o001, o002…）:

```
GET /api/works?q=曹全
→ items[0].object_count = 6, surviving_object_count = 5   # 6 件实物，5 件存世
→ items[0].title_zh = "曹全碑"
GET /api/works/cao-quan-bei → objects[] 全部 6 件附 details
```

### 8.2 仅拓本

某作品仅存拓本、无原石:

```
GET /api/works/{id} → objects[].object_type = "rubbing" × N
→ UI 列表行显示 "存世 3/3"（中性数字），**无**"存世原石"字样
→ ObjectDetail.survival_status = "存世" 对每件拓本成立
```

### 8.3 作者待考

```
GET /api/works/{id}
→ attributions = [] 或 [{role:"书写者", person_id:null, certainty:"uncertain", name_zh:"佚名"}]
→ UI: 署名节显示 "书写者：佚名（待考）"，人物链接不渲染
→ /api/works?person=<id> 不返回此作（person_id 为 null 不参与筛选）
```

### 8.4 无英译

```
GET /api/works/{id}
→ title_en=null, guide_en=null, background_en=null
→ 中文界面正常展示；英文界面标题中文原文、导读中文原文 + 缺译标签、来源节展示
→ WorkSummary.title_en=null 前端不渲染英译 span
```

---

## 9. 决策记录（2026-12-09 维护者确认）

维护者同意按建议采纳以下四项决策，实施细则按 §9.1–§9.4 执行：

| 编号 | 事项 | 决策 | 影响 |
|------|------|------|------|
| Q1 | works 列表响应形态：裸数组 vs 分页信封 | **双形态兼容**（§9.1）——不传 `page` 保裸数组保老客户端，传 `page` 走信封；唯一解析点在 useWorks | T44/T21 落地 |
| Q2 | `place` 筛选下作品统计是否收窄 | **不收窄**（§9.2）——统计是作品自身真值，收窄制造统计依赖上下文的错觉；"收录于 N 地"从 collections 长度取 | §3.2 口径 |
| Q3 | `composition_date` JSON 契约键集 | **冻结**（§9.3）——T15/T50/T51 与前端年代渲染共用同一键集；raw 不可空兜底历史数据，缺键=未知 | T15/T50/T51 前置 |
| Q4 | works 排序键：Work.id 改为年代次序 | **改**（§9.4）——编年栏目按 ID 排与栏目语义脱节（T08 已确认缺陷）；保留 `sort=id` 兼容参数回落 | T44/T51 |

### 9.1 Q1 双形态解析细则

- 后端：`page` 参数缺省走现有裸数组路径（不传 page 时现有调用形态零改动）；`page` 存在时返回 `{items, total, page, limit}` 信封，字段名冻结不再议。
- 前端唯一解析点：`useWorks` 按是否传 `page` 选择信封/数组分支，分支逻辑写进 queries.ts 单测（T27/T44 落地时补）。
- fastapi 无法以单一 response_model 表达两种类型——用 `page is None` 分支返回，Pydantic 层面分支，不碰数据模型。

### 9.2 Q2 统计不收窄细则

- `place` 筛选的作品行保持全作品 `object_count`/`surviving_object_count`（作品是知识单位，统计是其真值）；"收录于 N 地"从 `collections: PlaceSummary[]` 的长度取。
- 理由：同一作品在不同筛选下数字漂移会误导（2/6 在西安、6/6 在全省——同一作品两个真相）；"该点多少实物"归 PlaceDetail.object_count，不混入作品行。
- 若未来要"筛选内统计"，另立端点参数（如 `stats_scope=filter`），不混进作品行。

### 9.3 Q3 年代键集冻结细则

- 键集冻结为：`raw`（不可空，溯源锚点）+ `certainty`（certain/approximate/range/unknown）+ `year`/`era`/`range_start`/`range_end`（均可空）。
- 缺键=未知回退兜住历史数据：老记录不合契约时前端按 §6.1 规则走（raw 原文展示），无需为历史数据立即迁移；写入侧由 T15 迁移补齐。
- 不冻结的代价已支付：现状无枚举、无范围键、前端 dateText() 丢弃了 certainty/range，编年/检索/详情三处展示规则无法统一。

### 9.4 Q4 排序键细则

- 排序键为 `Dynasty.sort_order → composition_date 年（解析失败按 raw 字典序沉底）→ Work.id`。
- 保留 `sort=id` 兼容参数（显式 ID 排回落，老链接语义保留）；仅年无法解析的作品（如只有 raw「东汉晚期」）沉底到该朝代年代组末尾，同 raw 字典序——绝不猜测年份；赤贫组与有年组之间不混排。
- 分页正确性依赖同筛选同排序：年代序是确定函数，稳定性不劣于 ID 字典序（T44 跨页拼接验收依据）。

---


## 10. 风险与回滚

| 风险 | 缓解 |
|------|------|
| 响应形态双形态复杂度（信封 vs 裸数组） | 前端唯一解析点 `useWorks` 按 page 分支；后端 `page is None` 单分支，旧客户端形态零改动 |
| `person`/`place` 筛选 SQL 成本上升（多表 join） | 首版接受（T44 验收含耗时记录）；瓶颈另拆为优化任务（AGENTS 成本意识） |
| 排序键变更破坏分页稳定性 | 排序键定义为 filter 参数函数——同筛选同排序，跨页拼接无重复遗漏（T44 验收） |
| `composition_date` 冻结后历史数据不合契约 | 前端按缺键=未知回退（§6.1），后端写入侧由 T15 迁移补齐 |

**回滚方案**：契约文档先行，实施落在 T44（works 分页与筛选）后端 PR——新增参数全部可选，revert 即恢复现有参数集；排序键以 `sort=id` 兼容参数保留回落。响应形态双形态是向前兼容，回滚仅弃用信封形态。无 Alembic 迁移、无生产结构变更。
