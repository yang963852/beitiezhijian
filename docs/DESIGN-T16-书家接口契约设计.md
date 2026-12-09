# T16 书家接口契约设计

> **任务状态**：设计完成，七项决策已确认（2026-12-09，细则见 §10）；T57/T58/T59/T60 尚未实施。
> **前置条件**：T07 OpenAPI 与后端能力审计（已完成）、T13 作品与实物接口契约设计（决策已确认）。
> **前置条件核对**：T13 的 `Attribution.certainty` 文字枚举与实际数据库不一致，见 §1.5 与 D1；未发现已有 T16 设计、T16 分支或 T16 PR，工作区无未提交 T16 工作。
> **关联文件**：`B/app/models.py`、`B/app/schemas.py`、`S/pages/PersonDetailPage.tsx`
> **非目标**：不建设人物关系网络，不推测生卒年，不把一般关联包装成“代表作”，不实施 T57/T58/T59/T60。

---

## 1. 现状核实

### 1.1 现有端点

| 端点 | 响应模型 | 现状 |
|------|----------|------|
| `GET /api/people` | `PersonSummary[]` | 只支持 `q`，按 `title_zh` 排序；无朝代、范围、分页参数（main.py:452-458） |
| `GET /api/people/{person_id}` | `PersonDetail` | 通过 `attributions` 反查署名作品与实物；不区分角色/确定度，不加载人物来源（main.py:461-486） |

`SourceRef` 的 `entity_type` 已包含 `person`（models.py:324-330），但详情端点没有读取人物级来源。

### 1.2 数据模型实况

**Person**（models.py:348-372）：

- `id`、`title_zh`（必填）、`title_en`（可空）、`aliases`（数组）、`state`（`draft`/`reviewed` 校对状态）；
- `dynasty_id` **可空**，`dynasty_source` 是可空的朝代判定说明；
- `zh`/`en` 是自由文本简介，`notes_zh`/`notes_en` 是待考笔记；
- **没有结构化生卒年、没有历史评价字段、没有公开/私密可见性字段**。

**Attribution**（models.py:403-450）：

- `owner_type` 为 `work` 或 `object`，`work_id`/`object_id` 恰好一个非空；
- `role` 的 CHECK 枚举为：`author-and-calligrapher`、`author`、`calligrapher`、`copyist`、`colophon-author`、`engraver`、`title-writer`、`compiler`、`sponsor`、`unknown`（migrations/versions/bad834379514_initial_schema.py:201）；
- `certainty` 的 CHECK 枚举为：`documented`、`approximate`、`disputed`、`unknown`（migrations/versions/bad834379514_initial_schema.py:199）；
- `person_id` 可空：指向人物表；`name_zh`/`name_en` 是署名时使用的姓名，可能与本人物主名不同。

**边界数据**：

- `Work.guide_people` 是导读关联人物，不是署名归属（models.py:101）；
- `PersonRelation` 是人物关系网络（models.py:374-401），本任务非目标，不用于书家范围；
- `Claim.person_id` 是考证主张的关联人物（models.py:454 起），不是署名归属；
- `SourceRef.entity_type='person'` 是人物级来源，可用于简介、朝代说明等，但当前详情未暴露。

### 1.3 响应模型实况

**PersonSummary**（schemas.py:210-217）：`id`、`title_zh`、`title_en`、`aliases`、`dynasty_id`、`state`。

**PersonDetail**（schemas.py:220-225）：继承上述字段，加 `zh`、`en`、`works: WorkSummary[]`、`objects: ObjectSummary[]`。

**Attribution**（schemas.py:58-66）：`role`、`name_zh`、`name_en`、`person_id`、`certainty`、`note_zh`、`note_en`；不含所属作品/实物信息。

因此当前详情只能回答“这个人物出现在哪些作品/实物上”，**无法回答“以什么角色、以多大确定度出现”**，也无法区分主要署名与一般关联。

### 1.4 前端现状

- `LibraryPage` 用无参数的 `usePeople()` 拉取全部人物（LibraryPage.tsx:20），按 `dynasty_id` 分组，`dynasty_id` 为空者放入“时代待考”（LibraryPage.tsx:25-42、110-125）。
- 栏目文案仍使用笔记标题/提示（LibraryPage.tsx:66、76），人物入口链接仍是旧路径 `/person/:id`（LibraryPage.tsx:89、119）；这是 T59/T28 的迁移范围，不是 T16 的接口契约。
- `PersonDetailPage` 显示姓名、别号、朝代、简介、`works`、`objects`，但没有角色、确定度、来源、生卒年（PersonDetailPage.tsx:29-117）。
- 作品详情把 `Attribution.role` 原值直接渲染为 `[a.role]`（WorkDetailPage.tsx:66），没有角色文案，也没有确定度标签；`frontend/src/lib/labels.ts` 没有署名角色/确定度映射。
- 当前详情把“出现在某作品上”直接列在“署名的作品”标题下（PersonDetailPage.tsx:80-95），但没有说明角色或“争议”，容易被误读为确证关系。

### 1.5 契约冲突：`Attribution.certainty` 枚举

T13 §6.2 把署名确定度写成 `certain`（确证）| `attributed`（传说署名）| `uncertain`（存疑）；**实际数据库 CHECK 是 `documented` | `approximate` | `disputed` | `unknown`**（migrations/versions/bad834379514_initial_schema.py:199、models.py:423-424）。两者不是同一套值，不能静默混用。

- 代码是当前契约的权威来源（AGENTS.md §11：接口定义、配置和测试代码才是权威）。
- 本设计建议采用实际数据库四值，并把 T13 §6.2 的文字更正为同一枚举（文档修正，不改数据）。这是 T16 的前置决策 D1，见 §10。
- 若维护者坚持 T13 的三值，则需要数据库迁移和值映射；在缺少真实样本时映射不可靠，本设计不推荐。

### 1.6 数据可核实性声明

本环境**无法读取数据库**：`DATABASE_URL` 未设置，`127.0.0.1:5432` 连接被拒绝，系统没有 `psql`/`pg_isready`；仓库内没有人物或署名样本，`.private/` 为空。因此以下事实**未验证**：

- 人物总数、`state` 分布、`dynasty_id` 为空的人数；
- `attributions.role`/`certainty` 的实际分布，是否存在 `person_id` 非空但角色为 `author`/`engraver` 等的大量记录；
- 是否存在同一人物在同一作品上的多条署名、同一作品多人多角色；
- 是否存在仅有实物署名、没有作品署名的人物；
- `source_refs` 中 `entity_type='person'` 的覆盖情况；
- `aliases` 的实际内容、中英文姓名缺失情况；
- 是否存在 `attributions.person_id` 指向的人物姓名为“佚名/无名氏”或没有人物记录的情况；若存在匿名集合记录，需单独确认排除方式。

本设计只依据模型/迁移/现有代码和 T13 已冻结的接口原则定义契约；**样本核实前，任何依赖实际分布的结论都标“未验证”**。核实清单见 §9。

---

## 2. 实体边界与书家范围

### 2.1 只以 Attribution 作为书家身份依据

书家范围**只由 `Attribution.person_id` 决定**，不使用以下旁支：

| 数据 | 是否用于书家范围 | 理由 |
|------|------------------|------|
| `Attribution.person_id` | **是** | 唯一结构化的“人物—作品/实物—角色”关系 |
| `Work.guide_people` | 否 | 导读关联，不是署名 |
| `PersonRelation` | 否 | 人物关系网络，非本任务目标 |
| `Claim.person_id` | 否 | 考证主张的关联，不是署名 |
| `SourceRef.entity_type='person'` | 否 | 来源引用，不是署名 |
| 简介/笔记文本中的姓名 | 否 | 文本提及不能自动变成署名或书家身份 |
| `person_id` 为空、仅 `name_zh` 有值的 Attribution | 否 | 没有稳定人物 ID；姓名匹配不是身份识别，不能据此新建或合并人物 |

### 2.2 角色分类

角色分类按“是否明确断言书写者身份”划分，而不是按人物名声划分：

| 角色值 | 中文语义 | 分类 |
|--------|----------|------|
| `author-and-calligrapher` | 撰文并书写 | **显式书写者** |
| `calligrapher` | 书写者 | **显式书写者** |
| `copyist` | 抄写者/摹写者 | 相关书写角色 |
| `title-writer` | 题写者 | 相关书写角色 |
| `colophon-author` | 题跋作者 | 相关书写角色 |
| `author` | 撰文者 | 非书写角色 |
| `engraver` | 刻工 | 非书写角色 |
| `compiler` | 编纂者 | 非书写角色 |
| `sponsor` | 赞助/出资者 | 非书写角色 |
| `unknown` | 角色待考 | 非书写角色 |

**只有“显式书写者”角色可以作为书家身份的主要依据**。`copyist`/`title-writer`/`colophon-author` 是相关书写角色，可能是书家，但角色本身没有断言“书家”身份，因此不单独把人物升级为已确认书家；它们仍保留在一般人物查询和详情中。

“学者”不是数据库中的角色值；它通常体现为 `author`/`compiler`/`colophon-author` 等角色，归入 `related`；没有任何署名记录的人物归入 `none`。二者都保留在 `scope=all`，不因不是书家而删除。

### 2.3 `calligrapher_state` 派生

在 `PersonSummary`/`PersonDetail` 中增加派生字段：

```text
calligrapher_state:
  documented   # 至少一条显式书写者角色，且 certainty 为 documented
  approximate  # 没有 documented，但至少一条显式书写者角色，certainty 为 approximate
  disputed     # 没有 documented/approximate，但至少一条显式书写者角色，certainty 为 disputed/unknown
  related      # 没有显式书写者角色，但至少一条其它角色署名（含相关书写角色/非书写角色）
  none         # 没有任何署名记录
```

判定顺序：

1. 若存在 `role ∈ {author-and-calligrapher, calligrapher}` 且 `certainty = documented` → `documented`。
2. 否则，若存在上述角色且 `certainty = approximate` → `approximate`。
3. 否则，若存在上述角色且 `certainty ∈ {disputed, unknown}` → `disputed`。
4. 否则，若存在任意署名记录 → `related`。
5. 否则 → `none`。

说明：

- `documented`/`approximate` 只表示“有可核对的显式书写者署名（有据/大致）”，**不表示**人物一定是该作品的主要作者、代表书家或艺术水平最高者。
- `disputed` 只表示“显式书写者署名存在争议或确定度未知”；人物仍可访问，但不得渲染为已确证书家。
- `related` 包含撰文者、刻工、编纂者、赞助者、题跋者等；它们不进入 `scope=calligrapher`。
- `state`（`draft`/`reviewed`）是校对状态，**不参与** `calligrapher_state` 判定；草稿人物仍可出现，界面显示草稿标记。
- 同一人物同一作品可能有多条署名：取“最强”一条参与状态判定，但所有原始角色都保留在详情链接中。
- **匿名集合记录**：若 `Person` 中存在代表“佚名/无名氏”的集合记录，它不是一个可识别的书家个人，应由数据核实显式排除或单独展示；T16 不凭 `title_zh` 文本自动判定匿名，避免误伤同名人物。该情况当前未验证（§1.6）。

### 2.4 查询范围

建议 `GET /api/people` 增加 `scope` 参数：

| 值 | 含义 |
|----|------|
| `all`（默认） | 全部人物，保持现有一般人物查询 |
| `calligrapher` | `calligrapher_state ∈ {documented, approximate, disputed}` 的人物 |

- `scope=calligrapher` **包含争议人物**，由 `calligrapher_state` 区分；这样不会因争议而漏人，界面可以显示“争议署名”分组/标签。
- 如果产品最终只需要有据书家，可在 T57 加 `scope=documented`，但本设计不提前增加参数（YAGNI）。
- `scope` 不改变 `/api/people/{id}` 的详情可达性；任何人物 ID 仍可直接访问。

### 2.5 不自动生成“代表作”

- 本契约**不定义“代表作”**。没有编辑字段可以表达“代表作品”，从署名数量和确定度也推不出代表作。
- `primary_attribution`（§5.3）只表示“该作品/实物上有显式书写者角色且确定度为 documented/approximate”，是**关系分类**，不是作品价值或代表性排序。
- 界面文案应使用“主要署名作品”“其他关联”，不得把自动关联写成“代表作”。若未来需要真正的代表作，必须有显式编辑字段/关系并另行审批。

---

## 3. 查询接口契约

### 3.1 参数

```text
GET /api/people?
  q=<text>&              # 姓名关键词
  dynasty=<dynasty_id>&  # 朝代 ID（Dynasty.id，不是中文名）
  scope=<all|calligrapher>&
  page=<n>&limit=<n>     # 分页（T57）
```

- `q`：在 `title_zh`、`title_en`、`aliases` 中做不区分大小写的子串匹配；**不搜索**简介、笔记、角色或来源。中文按子串匹配，英文按大小写不敏感匹配。该语义依赖 T30 修复现有 `_search_filter` 只重复匹配同一列的缺陷（main.py:292-298）。
- `dynasty`：精确匹配 `Person.dynasty_id`；值来自 `/api/dynasties` 的 `id`。传入未知 ID → 空结果，不报错。
- `scope`：见 §2.4；非法值 → `422`。
- `page`：从 1 开始；不传时保持现有裸数组形态；传时返回分页信封。
- `limit`：可选，上限 500；传 `page` 而未传 `limit` 时默认 100，沿用 T13 §4 的约束。
- 多个条件按 **AND** 组合：`q`、`dynasty`、`scope` 同时存在时取交集；空结果合法。
- `scope` 是 T10 §3.4 `/persons` 参数的扩展；实施时需同步更新 T10 的参数表与查询键，默认 `all` 保持旧链接可用。

### 3.2 分页与响应形态

沿用 T13 Q1 的双形态兼容：

- 不传 `page` 且不传 `limit`：返回 `PersonSummary[]` 裸数组，现有客户端零改动，保持当前“返回全部匹配人物”的行为；显式传 `limit` 时按 `limit` 截断。
- 传 `page`：返回 `{items, total, page, limit}` 信封；`total` 为满足 q/dynasty/scope 的去重人物数；越界页返回空 `items` 且 `total` 正确。
- 前端唯一解析点在 `usePeople` 按是否传 `page` 选择形态；分支写进查询单测（T57）。
- 旧客户端不传新参数时，不会因为信封/字段变动而中断。

### 3.3 排序与无朝代分组

- 排序键冻结为：`Dynasty.sort_order ASC`（`dynasty_id` 为空者排最后）→ `title_zh ASC` → `Person.id ASC`。
- `title_zh` 使用数据库的确定性排序规则；T57 必须在测试库记录实际顺序，并用 `Person.id` 兜底，保证跨页稳定。若部署环境 collation 不稳定，T57 需固定 collation 或改用码点序并记录。
- `dynasty_id IS NULL` 的人物**不丢弃**：在无 `dynasty` 筛选时排在所有有朝代人物之后，界面可归入“时代待考”组（现有 LibraryPage 行为，T59 沿用）。
- 传 `dynasty` 筛选时，`dynasty_id IS NULL` 的人物不匹配，返回空是正确语义。
- 本设计**不增加** `dynasty=unknown` 保留值；若 T59 需要直接定位待考组，可在 T57 用现有排序 + 分页定位，或另行提出 T10 参数扩展并审批。

---

## 4. PersonSummary 契约

### 4.1 字段

现有字段保持不变：

```text
id, title_zh, title_en, aliases, dynasty_id, state
```

建议新增（全部带默认值，旧客户端可忽略）：

```text
calligrapher_state: "documented" | "approximate" | "disputed" | "related" | "none" = "none"
roles: string[] = []                    # 去重后的原始角色值，按 §6.1 角色顺序
attributed_work_count: int = 0          # 去重后的关联作品数
attributed_object_count: int = 0        # 去重后的关联实物数
works_preview: WorkPreview[] = []       # 最多 3 条，卡片摘要，不是代表作
```

新增字段与参数均为可选/带默认值；OpenAPI 与 `frontend/src/api/schema.ts` 由 T21/T57 重新生成，禁止手工修改生成产物。

`WorkPreview`：

```text
id: str
title_zh: str
title_en: str | null
role: str
certainty: str
```

### 4.2 `works_preview` 选择规则

- 只取该人物有署名的作品，最多 3 条；**不包含实物**。
- 优先选择显式书写者角色且 certainty 为 documented/approximate 的作品；其次显式书写者且 disputed/unknown；最后其它角色。
- 同一作品有多条署名时，选“最强”一条：先按上述优先级，再按 certainty `documented > approximate > disputed > unknown`，再按角色顺序（§6.1），最后按作品 ID。
- 预览按上述“强到弱”排序；同强度按 `Work.id` 升序，保证稳定。
- `works_preview` 只是卡片摘要，**不是排名、不是代表作**；界面不得用“代表作”文案。
- 人物只有实物署名时，`works_preview=[]`、`attributed_work_count=0`、`attributed_object_count>0`；卡片仍应展示该人物，不能因无作品而隐藏。

### 4.3 统计口径

- `attributed_work_count`：该人物在 `attributions(owner_type='work', person_id=...)` 中关联的**去重作品 ID 数**。
- `attributed_object_count`：同理按 `owner_type='object'` 去重实物 ID 数。
- 同一作品多角色/多署名只计一次；同一实物多署名只计一次。
- 统计来自一次批量聚合查询，禁止为每张卡片再请求人物详情或逐人 count（T57 验收）。

---

## 5. PersonDetail 契约

### 5.1 现有字段

`PersonSummary` 全部字段，加：

```text
zh: str | null
en: str | null
works: WorkSummary[]      # 兼容保留：所有关联作品（含争议/非书写角色）
objects: ObjectSummary[]  # 兼容保留：所有关联实物
```

### 5.2 新增字段

```text
sources: Source[] = []                 # 人物级来源（SourceRef.entity_type='person'）
work_links: PersonWorkLink[] = []      # 带角色/确定度的作品关联
object_links: PersonObjectLink[] = []  # 带角色/确定度的实物关联
```

`AttributionRef`：

```text
role: str
certainty: str
name_zh: str
name_en: str | null
note_zh: str | null
note_en: str | null
```

`PersonWorkLink`：

```text
work: WorkSummary
attributions: AttributionRef[]         # 同一人物的多条署名全部保留
primary_attribution: bool              # 见 §5.3
```

`PersonObjectLink`：

```text
object: ObjectSummary
attributions: AttributionRef[]
primary_attribution: bool
```

### 5.3 `primary_attribution`

- 为 `true` 当且仅当该链接至少有一条 `role ∈ {author-and-calligrapher, calligrapher}` 且 `certainty ∈ {documented, approximate}` 的署名。
- `disputed`/`unknown` 或其它角色不能把链接提升为 `primary_attribution=true`。
- 这个字段是关系强度分类，不是“代表作”标记；UI 使用“主要署名”/“其他关联”文案。

### 5.4 分组、去重与排序

- 按 `Work.id` / `Object.id` 分组：同一人物同一作品/实物的多条署名合并到一个链接的 `attributions[]`，不重复列出作品。
- `works`/`objects` 兼容字段也按同样去重规则生成，并保持与 `work_links`/`object_links` 相同顺序。
- 排序：`primary_attribution=true` 在前，其次 `false`；同组按 `Work.id`/`Object.id` 升序。T60 可在同组内按编年/标题重新排版，但不得把争议关联排到主要署名之前。
- `work_links` 与 `object_links` 分列，不把实物混入作品列表。
- `works`/`objects` 的旧字段保留到 T60 完成迁移；删除它们需要单独的破坏性变更评估，T16 不删除。

### 5.5 生卒年：交由 T58，不在 T16 造字段

- 当前 `Person` 没有结构化生卒年；T16 **不新增** `birth_year`/`death_year` 或伪占位值。
- T58 可以在批准后增加可选生卒字段（需支持确年、约年、区间、未知与来源）；字段形态、迁移和展示由 T58 冻结。
- T16 仅冻结展示边界：
  - 缺生卒信息时显示“生卒待考”，不显示 `0`、不显示朝代起止年、不从简介文本推断；
  - 有生卒信息时必须可追溯到来源/依据；
  - 不把约年渲染为确年。
- 因此 `PersonDetail` 当前不增加生卒字段；T58 实施时再扩展 OpenAPI 与前端类型。

### 5.6 历史评价与简介来源

- 不新增独立“历史评价”字段。评价性内容只能放在 `zh`/`en` 简介中，并通过 `sources` 提供来源；没有来源的评价不得作为确定结论展示。接口只提供人物级来源列表，不逐句认证文本；逐句出处由编辑侧保证。
- `notes_zh`/`notes_en` 是待考笔记，不是公开简介，也不作为评价来源；T16 不把它们暴露为公开字段。
- `dynasty_source` 是自由文本的朝代判定说明，T16 暂不暴露；正式依据走 `sources`。若 T58 需要展示朝代判定依据，再单独定义字段。
- 若未来确需独立的“历史评价”字段，应在 T58 或专门编辑模型中设计并明确来源/立场；T16 不先造字段，避免把无出处评价包装成知识结论。
- `sources` 为空时，详情页不渲染来源节，不显示“暂无来源”（来源是证据，不是必填段落，与 T13 §7 一致）。
- `sources` 是人物级来源（简介、朝代等）；单条署名本身的依据（`source_refs.entity_type='attribution'`）不在 T16 展开，T60 若需要可另行设计，不混入人物级来源。

---

## 6. 角色与确定度的展示契约

### 6.1 角色顺序与文案

接口返回原始角色值；前端用统一标签映射（T60/T23 实现）。建议顺序：

```text
author-and-calligrapher  撰文并书写 / Author and calligrapher
calligrapher             书写者 / Calligrapher
copyist                  抄写者 / Copyist
title-writer             题写者 / Title writer
colophon-author          题跋作者 / Colophon author
author                   撰文者 / Author
engraver                 刻工 / Engraver
compiler                 编纂者 / Compiler
sponsor                  赞助者 / Sponsor
unknown                  角色待考 / Unknown role
```

- 未识别角色值原样保留，排在已知角色之后；不得丢弃或改写成“书写者”。
- 角色标签是展示层映射，不改数据库值。
- 作品详情（T60）应显示 `role` 标签和 `certainty` 标签；当前直接渲染 `[a.role]` 的做法（WorkDetailPage.tsx:66）应替换。

### 6.2 确定度文案

采用实际数据库四值：

| 值 | 中文建议 | 英文建议 | 契约含义 |
|----|----------|----------|----------|
| `documented` | 有据署名 | Documented | 有文献/实物依据的署名 |
| `approximate` | 大致署名 | Approximate | 依据不精确或为传统说法，但非明确争议 |
| `disputed` | 争议署名 | Disputed | 归属存在争议 |
| `unknown` | 署名待考 | Unknown | 确定度未考定 |

- 未识别的确定度值原样保留，按 `unknown` 参与分类，并记入数据校验；不得当作 `documented`。
- `disputed`/`unknown` 的关联**可以链接到人物页**，但必须带确定度标签；人物页是“关联索引”，不是“确证断言”。这与 T13 §6.2 的“不链接到人物断言性页”并不矛盾：链接存在，但不渲染成确证。
- `calligrapher_state=documented` 需要至少一条 `documented` 的显式书写者署名；仅 `approximate` 产生 `approximate`；`disputed`/`unknown` 不能产生 `documented`/`approximate`。

### 6.3 与 T13 的冲突处理

T13 §6.2 的三值枚举与本契约不一致，处理建议见 §10 D1：

- **推荐**：以数据库四值为准，把 T13 §6.2 更正为 `documented`（有据）| `approximate`（大致）| `disputed`（争议）| `unknown`（待考）；T16/T60 共用四值标签。
- 不推荐把四值映射成三值：`approximate` 与 `disputed` 语义不同，强行映射会误导；也不推荐为此做数据迁移，当前没有足够样本支持映射。

---

## 7. 缺失值、异常与回退

| 场景 | 契约 |
|------|------|
| 人物没有任何署名 | `calligrapher_state="none"`；只在 `scope=all` 出现；详情 `works/objects/work_links/object_links` 为空，不报错 |
| 只有 `author`/`engraver`/`compiler`/`sponsor`/`unknown` 角色 | `related`；`scope=calligrapher` 不返回；`scope=all` 可访问；详情保留原始角色 |
| 只有 `copyist`/`title-writer`/`colophon-author` | `related`；保留角色，不自动升格为书家；T57 验收需记录该类人物数量 |
| 只有 `approximate` 的显式书写者署名 | `approximate`；`scope=calligrapher` 返回；详情 `primary_attribution=true`，但标签必须写“大致署名” |
| 只有 `disputed`/`unknown` 的显式书写者署名 | `disputed`；`scope=calligrapher` 返回，详情 `primary_attribution=false`；不得显示为确证 |
| 同一人物同一作品多条署名 | 合并为一个 `PersonWorkLink`，`attributions[]` 保留全部角色；计数按作品去重 |
| 只有实物署名、没有作品署名 | 仍可 `documented`/`approximate`/`disputed`；`works_preview` 为空、`attributed_object_count>0`；详情用 `object_links` |
| `dynasty_id` 为空 | 不丢弃；无筛选时排最后并归入“时代待考”；`dynasty` 筛选时不匹配 |
| `title_en`/`aliases` 为空 | 只展示可用字段，不渲染空占位 |
| `zh`/`en` 都为空 | 不渲染简介节；不显示“暂无简介”作为知识结论 |
| 人物级来源为空 | 不渲染来源节；不显示“暂无来源” |
| 缺生卒信息 | 显示“生卒待考”；不用 `0`、不用朝代起止年、不从简介推断 |
| 生卒字段未实施（T58 前） | 详情不出现 `birth_year`/`death_year`；前端不得请求或构造 |
| `state='draft'` | 仍可出现；显示草稿标记；不因草稿排除出书家范围 |
| `scope` 非法值 | `422`；URL 侧由 T27 清理 |
| `dynasty` 未知 ID | 空结果，不报错 |
| `page` 非数字/<1 | 按 T10 §6 在 URL 侧视为 1；直接请求 API 时由框架校验返回 `422` |
| `page` 越界 | 空 `items`，`total` 正确，不回绕 |
| 旧客户端不传新参数 | 裸数组与现有字段不变；新增字段有默认值 |
| 未识别 role/certainty | 原样保留，按 `related`/`unknown` 分类；数据校验记录，不 500 |

---

## 8. 验收示例（合成数据，非真实人物）

以下为契约测试向量，用于 T57/T60 实现与测试，不代表真实历史人物或作品。

### 8.1 范围分类

| # | 人物的署名（合成） | 期望 `calligrapher_state` | `scope=calligrapher` | 详情/卡片断言 |
|---|-------------------|---------------------------|----------------------|----------------|
| P1 | 作品 W1：`calligrapher` + `documented` | `documented` | 返回 | `work_links[0].primary_attribution=true`；`works_preview` 含 W1 |
| P2 | 作品 W1：`author` + `documented` | `related` | 不返回（`scope=all` 返回） | 原始角色保留；`primary_attribution=false` |
| P3 | 作品 W1：`calligrapher` + `approximate` | `approximate` | 返回 | `primary_attribution=true`；标签“大致署名” |
| P4 | 作品 W1：`calligrapher` + `disputed` | `disputed` | 返回 | `primary_attribution=false`；不得显示“确证书家” |
| P5 | 实物 O1：`calligrapher` + `documented` | `documented` | 返回 | `works_preview=[]`；`object_links` 含 O1 |
| P6 | 无任何署名 | `none` | 不返回（`scope=all` 返回） | 详情空列表；不报错 |
| P7 | 作品 W1：`copyist` + `documented` | `related` | 不返回 | 角色“抄写者”保留；不自动升为书家 |
| P8 | 作品 W1：`calligrapher` + `documented` 且 `author` + `documented` | `documented` | 返回 | 一个 `PersonWorkLink`，`attributions` 含两条；不重复作品 |
| P9 | 实物 O1：`calligrapher` + `documented`，且 `dynasty_id=null` | `documented` | 返回 | 无朝代筛选时排在末尾并归入“时代待考”；传 `dynasty` 时不匹配 |

### 8.2 查询与分页

```text
GET /api/people?scope=calligrapher&dynasty=<dynasty-id>&page=1&limit=50
→ { "items": PersonSummary[], "total": N, "page": 1, "limit": 50 }

GET /api/people?scope=calligrapher
→ 裸数组（未传 page），含 documented + approximate + disputed，不含 related/none

GET /api/people?dynasty=<unknown-id>
→ 200 + []（不报错）
```

- 无 `dynasty` 筛选时，`dynasty_id=null` 的人物出现在结果末尾；传 `dynasty` 时排除。
- `q` 命中 `title_zh`/`title_en`/`aliases` 任一；不因简介中出现姓名而命中。
- 同一人物不会因多条署名/多个作品在列表中重复；`total` 按人物 ID 去重。

### 8.3 详情

```text
GET /api/people/<P7-id>
→
{
  "calligrapher_state": "documented",
  "work_links": [
    {
      "work": { ... },
      "attributions": [
        { "role": "calligrapher", "certainty": "documented", ... },
        { "role": "author", "certainty": "documented", ... }
      ],
      "primary_attribution": true
    }
  ],
  "object_links": [],
  "sources": [ ... ],
  "works": [ ... ],
  "objects": []
}
```

- `works` 与 `work_links` 使用同一去重结果；旧客户端仍读 `works`。
- 缺生卒信息时不出现 `birth_year`/`death_year`；前端显示“生卒待考”（T60）。
- 人物来源为空时 `sources=[]`；前端不渲染来源节。

---

## 9. 数据核实前置与实施顺序（未执行）

### 9.1 先核实的问题

在 T20 运行基线或 T57 开始前，用隔离测试库执行只读统计（示例）：

```sql
-- 1. role/certainty 分布
SELECT role, certainty, count(*) FROM attributions
WHERE person_id IS NOT NULL
GROUP BY 1, 2 ORDER BY 1, 2;

-- 2. 人物状态与朝代缺失
SELECT state, count(*) FROM people GROUP BY 1;
SELECT count(*) FROM people WHERE dynasty_id IS NULL;

-- 3. 没有任何署名的人物
SELECT p.id, p.title_zh FROM people p
WHERE NOT EXISTS (
  SELECT 1 FROM attributions a WHERE a.person_id = p.id
);

-- 4. 同一人物同一作品的多条署名
SELECT person_id, work_id, count(*) FROM attributions
WHERE owner_type = 'work' AND person_id IS NOT NULL
GROUP BY 1, 2 HAVING count(*) > 1;

-- 5. 只有实物署名的人物
SELECT p.id FROM people p
WHERE EXISTS (
  SELECT 1 FROM attributions a
  WHERE a.person_id = p.id AND a.owner_type = 'object'
)
AND NOT EXISTS (
  SELECT 1 FROM attributions a
  WHERE a.person_id = p.id AND a.owner_type = 'work'
);

-- 6. 人物级来源覆盖
SELECT count(*) FROM source_refs WHERE entity_type = 'person';

-- 7. 姓名/别名缺失情况
SELECT count(*) FILTER (WHERE title_en IS NULL) AS no_en,
       count(*) FILTER (WHERE cardinality(aliases) = 0) AS no_alias
FROM people;

-- 8. 可能的匿名集合记录（仅人工复核，不能据此自动排除）
SELECT id, title_zh FROM people
WHERE title_zh LIKE '%佚名%' OR title_zh LIKE '%无名氏%';
```

> 上述 SQL 仅用于核实，不在本设计任务中执行；实际字段类型/函数可能要求调整。核实结果须记录在 T20/T57 的验收证据中。

### 9.2 实施顺序

1. **T20**：建立可复现的数据库基线，取得真实人物/署名样本。
2. **D1 先决**：确认 `Attribution.certainty` 采用数据库四值并更正 T13 §6.2 文档；未确认前 T57 不得实现确定度标签。
3. **T57**：实现 scope/dynasty/q/分页、`calligrapher_state`、`roles`、计数和 `works_preview`；用 §8 向量验证。
4. **T58**：在批准后增加结构化生卒信息与来源；T16 的生卒展示边界继续有效。
5. **T59/T60**：迁移书家图录与详情，使用 `work_links`/`object_links` 与角色/确定度标签。

本设计**不包含任何 Alembic 迁移**；T58 的字段/迁移另行审批。

---

## 10. 决策记录（2026-12-09 维护者确认）

维护者同意按建议采纳以下七项决策，实施细则按 §2–§7 执行。本记录只冻结书家数据契约，**不构成 T57/T58/T59/T60 的实施授权**；各任务仍按自身前置条件（真实样本核实、接口方案批准、迁移批准）单独确认后落地。

| 编号 | 事项 | 决策 | 影响 |
|------|------|------|------|
| D1 | `Attribution.certainty` 枚举冲突 | **采用数据库四值 `documented`/`approximate`/`disputed`/`unknown`，更正 T13 §6.2 枚举文字并明确争议链接语义（文档修正，不改数据）**（§1.5、§6.3） | T13/T57/T60 |
| D2 | 书家范围角色规则 | **只有 `author-and-calligrapher`/`calligrapher` 作为显式书写者；其它角色归 related**（§2.2–§2.3） | T57/T59 |
| D3 | `scope` 参数 | **新增 `scope=all|calligrapher`，默认 `all`，`calligrapher` 含 documented+approximate+disputed**（§2.4、§3.1） | T57/T10 |
| D4 | PersonSummary 扩充 | **新增 `calligrapher_state`、`roles`、作品/实物计数、`works_preview`**（§4） | T57/T59 |
| D5 | PersonDetail 关联结构 | **新增 `work_links`/`object_links`/`sources`，保留旧 `works`/`objects`；不自动生成代表作**（§5） | T57/T60 |
| D6 | 生卒/历史评价 | **T16 不新增字段；生卒与来源交 T58；评价只在有来源的简介中**（§5.5–§5.6） | T58/T60 |
| D7 | 分页、排序与待考分组 | **沿用 T13 双形态；朝代 sort_order → title_zh → id；未知朝代排最后，不新增 sentinel**（§3.2–§3.3） | T57/T59 |

### 10.1 实施边界

1. **D1 先决**：先按 D1 更正 T13 §6.2 的文档文字，再实施 T57/T60 的确定度标签；不做数据迁移，不改数据库枚举。
2. **保留全量查询**：`scope=all` 始终保留 `related`/`none` 人物及原始角色；`scope=calligrapher` 只做目录收窄，不删除人物。
3. **兼容优先**：新增查询参数与字段全部可选/带默认；保留 `works`/`objects` 与裸数组形态，T60 迁移后再评估删除。
4. **不造代表作**：`primary_attribution` 只表示关系强度；若未来需要真正的代表作，必须有显式编辑字段并另行审批。
5. **数据核实先行**：T20/T57 按 §9 核实角色/确定度分布、空朝代、重复署名、实物-only 人物与来源覆盖；核实前不把未验证项当作通过。
6. **实施顺序**：T20 数据基线 → D1 文档更正 → T57 查询与卡片 → T58 生卒/来源 → T59/T60 页面与详情。

---

## 11. 风险与回滚

| 风险 | 缓解 |
|------|------|
| 书家范围过严，遗漏只以 copyist/colophon 出现的人物 | `scope=all` 保留全部人物；详情保留原始角色；§9 核实此类人物数量，必要时再评审角色分类 |
| 范围过宽，把撰文者/刻工误作书家 | 只有显式书写者角色进入 `scope=calligrapher`；`related` 不进入；卡片/详情显示原始角色 |
| `Attribution.certainty` 枚举冲突导致错误标签 | D1 先确认；采用数据库四值；未识别值按 unknown 保留，不冒充 documented |
| 把自动关联渲染成“代表作” | `primary_attribution` 只作关系分类；UI 用“主要署名/其他关联”；不生成代表作字段 |
| 同一作品多角色导致重复链接/重复计数 | 按 Work/Object ID 分组；`attributions[]` 保留全部角色；计数去重 |
| 只有实物署名的人物在卡片无作品可显示 | 仍纳入 scope；卡片显示实物计数/角色；详情用 `object_links` |
| 未知朝代人物在分页中丢失 | 无筛选时排最后并归入待考组；有筛选时按语义排除；T57 记录实际顺序 |
| `title_zh` 排序受数据库 collation 影响 | 记录测试库顺序，`Person.id` 兜底；必要时固定 collation |
| 人物来源覆盖不足，简介无依据 | 不伪造来源；空来源不渲染来源节；编辑侧另行补资料 |
| 生卒年未实施被误填 | T16 不设占位字段；T58 前详情无生卒字段；UI 显示“待考” |
| 旧客户端读取 `works`/`objects` 受影响 | 保留旧字段与裸数组形态；新字段全部可选/带默认；T60 迁移后再评估删除 |
| 列表 N+1 或逐卡片请求详情 | 一律批量聚合；T57 验收“不为每张卡片额外请求人物详情” |

**回滚方案**：本任务只新增设计文档，无代码、无迁移、无部署。后续实施若拆分落地，新增参数/字段均为可选且有默认值；回滚只需移除新参数/字段的读取与派生，现有 `/api/people`、`/api/people/{id}` 与 `LibraryPage`/`PersonDetailPage` 行为不变。任何数据库迁移均不在 T16 范围内。

---

## 12. 验收走查（实施步骤与验收标准）

| 验收条款 | 本设计的证据 |
|----------|--------------|
| 区分书写者、撰文者、学者及争议署名 | §2.2 角色分类表；§2.3 `calligrapher_state`；§6 角色/确定度标签；§8 P1–P7 |
| 定义姓名、朝代查询和无朝代分组 | §3.1 q/dynasty；§3.3 排序与 `dynasty_id=NULL` 待考组；§8.2 查询示例 |
| 确认生卒信息、历史评价和简介来源 | §5.5 生卒交 T58 且缺省“待考”；§5.6 评价只在有来源简介中；`sources` 新增；§1.2 现状 |
| 区分代表作品、一般关联作品与实物 | §5.2–§5.4 `work_links`/`object_links`、`primary_attribution`；§2.5 不自动生成代表作；§8.3 |
| 书家范围有可复核依据 | §2.1 只以 Attribution 为依据；§2.2–§2.3 角色+确定度规则；§9 核实清单 |
| 缺生卒年允许待考 | §5.5、§7 缺失表；不填 0、不用朝代起止年 |
| 关联不会自动变成确证代表作 | §2.5、§5.3；`primary_attribution` 不等于代表作；UI 文案约束 |
