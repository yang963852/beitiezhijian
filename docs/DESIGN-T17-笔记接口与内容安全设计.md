# T17 笔记接口与内容安全设计

> **任务状态**：设计完成，八项决策已确认（2026-12-09，按维护者授权采纳建议；细则见 §9）。
> **前置条件**：T07 OpenAPI 与后端能力审计（已完成）、T08 需求差距矩阵与首版范围确认（已完成）。
> **前置条件核对**：现有 `Note` 表未接入任何端点；未发现已有 T17 设计、T17 分支或 T17 PR；工作区无未提交 T17 工作。
> **关联文件**：`B/app/models.py`、`B/app/schemas.py`、`B/app/main.py`
> **非目标**：不建账号、投稿、评论或在线编辑，不实现 T61–T65。

---

## 1. 现状核实

### 1.1 现有 Note 模型

`Note`（models.py:508-533）：

| 字段 | 现状 | 与公开阅读的关系 |
|------|------|------------------|
| `id` | 稳定 ID | 可用于 `/notes/:id` |
| `title_zh` | 必填 | 列表/详情标题 |
| `title_en` | 可空 | 英文标题可选 |
| `category` | CHECK：`topic`/`path`/`close-reading`/`books`/`shulun` | 内部阅读笔记分类，非公开栏目体系 |
| `period` | 可空文本 | 内部时期标签 |
| `order` | 必填整数 | **内部排序序号，不是日期** |
| `state` | CHECK：`draft`/`reviewed` | **校对状态，不是发布状态** |
| `zh`/`en` | 可空文本 | 正文；当前未声明格式，产品要求 Markdown |
| `people_ids`/`works_ids`/`objects_ids` | 文本数组 | 内部关联；非公开阅读契约 |

`Note` 的模型注释明确写着“阅读笔记表：古代书论章节等阅读笔记，当前尚未接入核心业务”。因此现存记录**不能**因为 `state='reviewed'` 或 `order` 有值就自动视为作者公开文章。

### 1.2 端点与响应模型

- `GET /api/notes`、`GET /api/notes/{id}` **均不存在**（main.py 只有 health/dynasties/works/objects/places/sources/people/stats）。
- `schemas.py` 没有 Note 响应模型。
- `GET /api/stats` 的 `notes` 当前硬编码为 `0`（main.py:502），尚未读取 Note 表。
- `SourceRef` 的 `entity_type` 已包含 `note`（models.py:324-330），但当前未使用。

### 1.3 前端与路由

- 当前没有 `/notes` 页面或 `/notes/:id` 页面；导航“笔记”仍指向 `/library`，而 `/library` 实际是人物索引（LibraryPage.tsx:66-76、navigation.ts:30）。
- T09 已确定：`/notes` 为公开文章目录，`/notes/:id` 为详情；旧 `/library` 迁移为书家入口（T09 §2.1、§2.2）。
- T10 §3.5 已确定 `/notes` 的 URL 参数为 `q`（标题关键词）与 `page`；详情不接收筛选参数。
- `frontend/package.json` 当前没有任何 Markdown 渲染依赖；T65 需单独批准依赖与安全方案。

### 1.4 与公开内容相关的缺口

| 缺口 | 证据 | 归属 |
|------|------|------|
| 无显式公开/私有字段 | Note 只有 `state` | T17 §3、T61 |
| 无真实发布日期 | 只有 `order`；`order` 不是日期 | T17 §3、T61 |
| 无摘要字段 | Note 无 `summary_zh/en` | T17 §3、T61 |
| 无公开列表/详情端点 | main.py 无 `/api/notes` | T62/T63 |
| 列表可能泄露正文/私有存在性 | 无端点，故需先定契约 | T17 §4、§5 |
| Markdown 渲染与 XSS 边界未定 | 无渲染依赖与规则 | T17 §5、T65 |
| stats 的 notes 口径未定 | 硬编码 0 | T62 |
| 分类/时期/关联数组可能被误当公开栏目 | `category`、`period`、`*_ids` 存在 | T17 §2 |

### 1.5 数据可核实性声明

本环境**无法读取数据库**：`DATABASE_URL` 未设置，`127.0.0.1:5432` 连接被拒绝，系统没有 `psql`/`pg_isready`；仓库内没有笔记样本，`.private/` 为空。因此以下事实**未验证**：

- Note 记录总数、`state`/`category` 分布、`order` 是否唯一；
- 正文 `zh`/`en` 的空值比例、语言覆盖、是否为 Markdown；
- 是否存在阅读笔记引用第三方文本、图片或未清算版权的内容；
- 是否存在可直接作为作者文章公开的记录；
- 是否存在未来日期/发布日期依据（当前根本没有发布日期字段）；
- `source_refs.entity_type='note'` 的覆盖情况。

本设计只依据模型/迁移/现有代码和 T09/T10 已确认的路由与 URL 约定定义契约；**样本核实前，任何依赖实际分布的结论都标“未验证”**。核实清单见 §8。

---

## 2. 阅读笔记与作者文章的关系

### 2.1 结论：v1 复用 Note 表，公开必须逐条显式授权

- 现存 `Note` 记录是**阅读笔记**，可能是书论摘录、读书札记或资料整理；不能自动等同于“作者公开文章”。
- v1 不新建 `Article` 表，也不重命名 `Note`；在 `Note` 上增加显式公开字段（T61），只有维护者逐条确认的记录才进入公开接口。
- 公开状态与以下字段**严格分离**：
  - `state`：校对状态（draft/reviewed），不是发布状态；
  - `order`：内部排序序号，不是发布日期；
  - `category`/`period`：内部标签，不是公开栏目或筛选体系；
  - `people_ids`/`works_ids`/`objects_ids`：内部关联，v1 不对外暴露。
- 若编辑核实后发现“阅读笔记”和“作者文章”需要不同字段、权限或版权处理，应在 T61 之前拆成独立实体并另行评审；T17 不预设拆分。
- 版权与准确性：阅读笔记可能包含第三方引文；只有原创或权利已确认、内容经校对的文章才可公开。接口无法自动判断版权，必须由编辑流程保证。
- `source_refs.entity_type='note'` 虽已允许，但 v1 的公开响应不暴露 note 级来源列表；若文章需要文末引用，T63/T65 另行设计，不把内部来源数组混入首版列表/详情。

### 2.2 为什么不在 v1 增加 `note_type`

- 公开与否已由显式 `visibility` 表达，不需要再用类型字段区分“阅读笔记/文章”。
- `category` 已有五种阅读笔记分类；把它复用作“文章类型”会让内部资料语义漂移。
- 新增 `note_type` 需要额外数据回填和展示规则，当前没有明确需求（YAGNI）。
- 若未来需要公开栏目分类，另立设计，不把现有 `category` 直接暴露。

---

## 3. 可见性矩阵与数据契约（T61 依赖）

### 3.1 建议新增字段（需 T61 迁移批准）

| 字段 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `visibility` | `private` \| `public` | `private` | 显式公开开关；旧记录默认私有 |
| `published_at` | `Date` 可空 | `NULL` | 真实发布日期；只表示日期，不伪造时刻 |
| `summary_zh` | `Text` 可空 | `NULL` | 可选中文摘要；不自动截取正文 |
| `summary_en` | `Text` 可空 | `NULL` | 可选英文摘要；不自动翻译 |

- `published_at` 使用日期而非时间：列表按日期倒序、同日按 `id` 稳定；不构造虚假时间。
- `summary_*` 为编辑撰写的**纯文本**，不从正文自动提取，也不按 Markdown 渲染；列表不返回正文，见 §4。
- 建议数据库 CHECK：
  - `visibility IN ('private', 'public')`；
  - `visibility = 'private' OR (state = 'reviewed' AND published_at IS NOT NULL)`——公开必须已校对且有日期。
- 不建议把“必须有正文”写入 DB CHECK：公开但暂无正文的记录应返回明确的“暂无正文”状态（T65），而不是被 404 掩盖；由编辑流程和数据核实提示。
- 建议索引：`(visibility, state, published_at DESC, id)`（或等价的 partial index），服务公开列表；不提前加其他索引。

### 3.2 单一公开谓词（所有公开读取共用）

```text
is_public(note) =
  visibility = 'public'
  AND state = 'reviewed'
  AND published_at IS NOT NULL
  AND published_at <= CURRENT_DATE
```

- `published_at` 为未来日期时视为**尚未发布**（不提供排期 UI；编辑应填真实日期）。
- 正文是否存在**不影响** `is_public`；正文缺失时详情页显示“暂无正文”（§6）。
- `order`、`category`、`period`、`people_ids` 等**不参与**公开判定。
- 列表、详情、stats 必须复用同一个谓词/查询函数；禁止各自复制过滤条件。任一实现不一致，视为内容泄露缺陷。

### 3.3 可见性矩阵

| `visibility` | `state` | `published_at` | 公开？ | 列表 | 详情 | stats |
|--------------|---------|----------------|--------|------|------|-------|
| `private` | 任意 | 任意 | 否 | 不出现 | 404 | 不计 |
| `public` | `draft` | 任意 | 否 | 不出现 | 404 | 不计 |
| `public` | `reviewed` | `NULL` | 否 | 不出现 | 404 | 不计 |
| `public` | `reviewed` | 未来日期 | 否（视为未发布） | 不出现 | 404 | 不计 |
| `public` | `reviewed` | 今天或过去 | 是 | 出现 | 可读 | 计入 |
| 旧记录（迁移前无 `visibility`） | 任意 | 无 | 否 | 不出现 | 404 | 不计 |

- `order` 很高、`category` 很“像文章”都不能改变上表。
- `state='reviewed'` 单独不构成公开。
- 不存在 403：未公开与不存在统一 404，避免通过响应差异探测私有记录。

### 3.4 迁移与回滚（T61）

- 迁移新增列时：`visibility` 默认 `private`、`published_at`/`summary_*` 默认 `NULL`；**不回填发布日期，不自动公开任何旧记录**。
- 迁移后旧记录仍不出现于任何公开接口；stats 仍为 0，直到有记录被显式公开。
- 回滚：删除新增列或回退迁移；旧记录与正文不受影响；公开端点同时关闭。
- 迁移/索引/CHECK 的实际 SQL 属 T61 审批范围，本设计不执行。

---

## 4. 接口契约

### 4.1 列表 `GET /api/notes`

```text
GET /api/notes?
  q=<text>&        # 标题关键词，可选
  page=<n>&        # 默认 1
  limit=<n>        # 默认 20，上限 100
```

- **新端点无旧客户端**，始终返回分页信封：

```json
{
  "items": [
    {
      "id": "note-example",
      "title_zh": "示例标题",
      "title_en": null,
      "published_at": "2026-12-01",
      "summary_zh": null,
      "summary_en": null
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 20
}
```

- `NoteSummary` 只含上述字段；**不返回正文、`state`、`visibility`、`order`、`category`、`period`、关联 ID**。
- `q` 只匹配 `title_zh`/`title_en` 的不区分大小写子串；**不搜索正文、摘要、分类或关联**。这样列表不会因正文命中泄露未公开文本，也避免“能搜到但看不到”的存在性侧信道。
- `q` 的实现应修正现有 `_search_filter` 只重复匹配同一列的缺陷（main.py:292-298），与 T30 一致。
- 排序：`published_at DESC`，同日 `id ASC`；**不使用 `order` 排序**。
- `total` 为满足 `q` 与公开谓词的去重记录数；`total` 不包含私有记录。
- 空结果返回 `200`、`items=[]`、`total=0`。
- `limit` 默认 20、上限 100；它是 API 参数，**不开放为 UI**，T10 §3.5 的用户可见参数仍只有 `q`/`page`。`page` 非正整数按 T10 §6 在 URL 侧清理，直接请求 API 时由框架校验返回 `422`；越界页返回空 `items`，`total` 正确。
- 不提供分类/时期/标签筛选（T62 非目标）；`category` 不进入公开 API。

### 4.2 详情 `GET /api/notes/{note_id}`

```json
{
  "id": "note-example",
  "title_zh": "示例标题",
  "title_en": null,
  "published_at": "2026-12-01",
  "zh": "## 小标题\n\n正文……",
  "en": null
}
```

- 使用与列表**相同的公开谓词**；私有、草稿、无日期、未来日期、不存在的 ID **统一返回 404**，`detail="note not found"`。
- 404 不返回标题、日期、正文、摘要或“存在但未公开”的提示；不区分“私有”与“不存在”。
- `NoteDetail` 只含 `id`、`title_zh`、`title_en`、`published_at`、`zh`、`en`；**不返回 `state`/`visibility`/`order`/`category`/`period`/关联 ID**。
- `zh`/`en` 是 **Markdown 源文本**，允许 `null`；不在 API 层把 Markdown 渲染成 HTML。
- 公开但两种正文都为空的记录返回 `zh=null, en=null`，由前端区分“暂无正文”（§6）；不 404，也不伪造文本。
- 详情不接收筛选参数；旧分享链接带查询串可忽略，不报错（T10 §3.6）。

### 4.3 统计 `GET /api/stats`

- `stats.notes` 必须等于满足公开谓词的记录数；**不得**返回 Note 总行数或私有记录数。
- T61/T62 实施前保持当前硬编码 `0` 是安全的；T62 改为公开计数后，仍需与列表/详情共用同一谓词。
- 其他 stats 字段不在 T17 范围内，不因此改动。

---

## 5. Markdown 内容安全规则

### 5.1 信任模型

- 笔记正文是不可信输入：可能来自作者、导入或历史数据；一律按不可信 Markdown 处理。
- 数据库保存 Markdown 源文本；渲染在客户端完成，API 不返回 HTML。
- 禁止 `dangerouslySetInnerHTML` 直接注入正文；渲染器必须自行生成 React 节点或经过同等安全处理。
- 日志不得记录正文内容；只记录 ID、错误类型等非敏感信息。

### 5.2 允许的 Markdown 子集

首版只承诺以下结构（T65 实现）：

- 标题、段落、强调/斜体、列表（有序/无序）、引用、链接、图片；
- 行内代码与代码块可按纯文本显示，不做语法高亮；
- **不支持**表格、脚注、数学公式、嵌入内容、HTML 片段、自动播放媒体。

不在子集内的语法应按纯文本安全显示或忽略，不得变成可执行 HTML。

### 5.3 链接规则

- 允许协议：`http:`、`https:`，以及同源根相对路径（如 `/works/...`）。
- **拒绝** `javascript:`、`data:`、`vbscript:`、`file:`、`blob:` 等危险协议；协议校验在解析后的 URL 上做，不只做字符串前缀判断。
- 外链由渲染器统一添加 `target="_blank"` 与 `rel="noopener noreferrer"`；作者不能自行注入 `target`/`rel`。
- 外链应有可识别的外部标记（T65/设计令牌）；不强制弹窗。
- 不自动把纯文本 URL 变成可点击链接，除非渲染器对该 URL 通过同一协议校验。

### 5.4 图片规则

- 允许 `https:` 图片与同源相对路径；生产环境不允许外部 `http:` 图片（混合内容）。
- 拒绝 `data:`、`blob:`、`javascript:` 图片地址。
- 图片必须有替代文本（`alt`）；缺失时按空 `alt` 渲染并记入编辑校验，不阻塞阅读。
- 渲染器统一设置 `loading="lazy"`、`decoding="async"`、`max-width: 100%`、高度自适应；不引入固定宽高造成溢出。
- 图片版权与来源：只使用许可明确、可署名的图片，并注明来源/许可（与 AGENTS.md 图像资源条款、T49 一致）。接口不自动判断版权，编辑侧负责。
- 外部图片会暴露访问者 IP；首版只允许已核实来源的图片，若后续需要代理/缓存，另立方案。

### 5.5 原始 HTML 与危险元素

- **不渲染原始 HTML**：`<script>`、`<style>`、`<iframe>`、`<object>`、`<embed>`、`<form>`、`<svg onload=...>`、事件属性（`onerror` 等）一律不执行。
- 渲染器可将 HTML 标签剥离、保留纯文本，或按转义文本显示；T65 固定一种并测试。无论哪种，标签、属性和脚本不得进入 DOM 执行。
- 不允许作者自定义 `style`、`class`、`id` 或事件属性。
- 不允许 `dangerouslySetInnerHTML` 渲染笔记正文。

### 5.6 渲染器与依赖建议（T65 批准）

- 推荐 `react-markdown`（CommonMark，默认不执行原始 HTML）+ 自定义 `a`/`img` 组件 + `urlTransform` 协议白名单；**不使用 `rehype-raw`**。若未来启用任何 HTML 插件，必须同时引入 `rehype-sanitize` 并重新评审。
- 备选 `marked` + `DOMPurify` 需要 `dangerouslySetInnerHTML`，攻击面更大，不作为首选。
- 新依赖须经 T65 批准，记录版本、许可证、体积与 4C4G3M 环境下的加载影响；只在 `/notes/:id` 详情路由懒加载，列表页不加载渲染器。
- 渲染失败时回退为转义的纯文本阅读，不白屏、不执行未净化内容（T65 风险回滚）。

### 5.7 XSS/链接测试向量

以下为安全测试样例（合成）：

| 输入 | 期望 |
|------|------|
| `<script>alert(1)</script>` | 不执行；无脚本节点 |
| `<img src=x onerror=alert(1)>` | 不执行；不生成带事件属性的 img |
| `[点我](javascript:alert(1))` | 链接不渲染为可点击危险 URL；不执行 |
| `![图](javascript:alert(1))` | 图片地址被拒绝；不请求 |
| `[点我](data:text/html;base64,...)` | 拒绝 `data:` |
| `[点我](vbscript:...)` | 拒绝 |
| `<iframe src="https://example.com"></iframe>` | 不生成 iframe |
| `<svg onload=alert(1)>` | 不生成可执行 SVG |
| `<form action=...>` | 不生成表单 |
| `<a href="https://example.com" target="_self">` | 外链由渲染器统一加 `target=_blank`/`rel` |
| `![图](https://example.com/a.png)` 无 alt | 可显示但 alt 为空，记入校验 |
| `![图](http://example.com/a.png)` | 生产环境拒绝或转为不可加载提示 |
| 超长 URL / 超宽图 | 不横向溢出（T65 布局测试） |

---

## 6. 缺译、空正文与回退

### 6.1 标题

- `title_zh` 必填；`title_en` 可空。
- 英文界面缺 `title_en` 时显示中文标题，不渲染空白标题；标题是身份信息，不做机器翻译。
- 中文界面始终显示 `title_zh`。

### 6.2 摘要

- 摘要可选，且**只由编辑提供**；不从正文自动截取。
- 当前语言摘要缺失时，列表不显示摘要；不回退到另一种语言的摘要，不显示正文片段。
- 摘要缺失不是错误，不渲染“暂无摘要”占位。

### 6.3 正文

| `zh` | `en` | 当前语言 | 行为 |
|------|------|----------|------|
| 有 | 有 | zh | 显示中文正文 |
| 有 | 有 | en | 显示英文正文 |
| 有 | 空 | zh | 显示中文正文 |
| 有 | 空 | en | 显示中文正文 + “暂无英文译文”提示 |
| 空 | 有 | zh | 显示英文正文 + “暂无中文正文/译文”提示 |
| 空 | 有 | en | 显示英文正文 |
| 空 | 空 | 任意 | 显示“暂无正文”，与“缺译文”明确区分 |

- 不做自动翻译，不伪造缺失语言。
- “暂无正文”（两种语言都无）与“暂无英文/中文译文”（另一种语言有）必须使用不同文案（T65 验收）。
- 正文为空但记录公开时，详情仍返回 200 与标题/日期；不 404，不泄露为私有。

---

## 7. 验收示例（合成数据，非真实文章）

以下为契约测试向量，不代表真实笔记内容。

### 7.1 可见性

| # | 状态（合成） | 期望 |
|---|--------------|------|
| N1 | `public` + `reviewed` + `published_at=2026-12-01` + 中英正文 | 列表出现；详情可读；stats 计入 |
| N2 | `public` + `reviewed` + 日期 + 仅中文正文 | 英文界面显示中文 + 缺译提示 |
| N3 | `public` + `reviewed` + 日期 + 仅英文正文 | 中文界面显示英文 + 缺译提示 |
| N4 | `public` + `reviewed` + 日期 + 两种正文均空 | 列表出现；详情 200 + “暂无正文” |
| N5 | `public` + `draft` + 日期 + 正文 | 列表不出现；详情 404；stats 不计 |
| N6 | `public` + `reviewed` + `published_at=NULL` | 列表不出现；详情 404；stats 不计 |
| N7 | `public` + `reviewed` + 未来日期 | 列表不出现；详情 404；stats 不计 |
| N8 | `private` + `reviewed` + 日期 + 正文 | 列表不出现；详情 404；stats 不计 |
| N9 | 迁移前旧记录（无 `visibility`） | 视为私有；列表/详情/stats 均不出现 |
| N10 | 两条同日公开文章 | 按 `id` 升序，翻页稳定 |
| N11 | `q` 只命中某私有文章正文 | 不返回该文章；列表无存在性提示 |
| N12 | 私有 ID 与不存在 ID | 同为 404，响应体一致 |

### 7.2 内容安全

- N13：§5.7 所有 XSS 向量均不可执行；外链带 `rel="noopener noreferrer"`。
- N14：无 alt 图片 alt 为空并进入校验；外部 http 图片不被加载。
- N15：超宽图/超长链接在窄屏不横向溢出（T65）。
- N16：渲染器失败时回退为转义纯文本，不白屏、不执行脚本。

### 7.3 列表与统计

- N17：列表响应不含 `zh`/`en` 正文、`state`、`visibility`、`order`、`category`、`period`、关联 ID。
- N18：`order=100` 但日期较旧的文章按日期排在后面，排序不使用 `order`。
- N19：stats.notes 等于公开记录数，不等于 Note 总行数。
- N20：`q` 只匹配标题；正文命中但标题不命中的记录不出现。

---

## 8. 数据核实前置与实施顺序（未执行）

### 8.1 先核实的问题

在 T20 运行基线或 T61 开始前，用隔离测试库执行只读统计（示例）：

```sql
-- 1. 状态与分类分布
SELECT state, category, count(*) FROM notes GROUP BY 1, 2 ORDER BY 1, 2;

-- 2. 正文缺失与双语覆盖
SELECT count(*) FILTER (WHERE zh IS NULL) AS no_zh,
       count(*) FILTER (WHERE en IS NULL) AS no_en,
       count(*) FILTER (WHERE coalesce(zh,'') = '' AND coalesce(en,'') = '') AS no_body
FROM notes;

-- 3. 标题/摘要现状（summary 列尚不存在，迁移前只查标题）
SELECT count(*) FILTER (WHERE title_en IS NULL) AS no_title_en
FROM notes;

-- 4. order 是否唯一/是否有排序号被误当日期（order 是保留字，需加引号）
SELECT "order", count(*) FROM notes GROUP BY 1 HAVING count(*) > 1;

-- 5. note 级来源覆盖
SELECT count(*) FROM source_refs WHERE entity_type = 'note';
```

- 迁移后（T61）再核实 `visibility`、`published_at`、`summary_*` 的填充情况；公开但正文为空、未来日期、公开但 draft 的记录都应列入复核。
- 内容审计：抽样检查 Markdown 中的原始 HTML、`javascript:`/`data:` 链接、外部图片、无 alt 图片和第三方引文；只读抽样，不执行脚本。

### 8.2 实施顺序

1. **T20**：建立可复现的数据库基线，取得真实笔记样本。
2. **T17 决策确认**：确认 D1–D8（§9）。
3. **T61**：按批准方案增加 `visibility`/`published_at`/`summary_*` 与迁移；旧记录默认私有；验证升级与回滚。
4. **T62**：列表 API、公开谓词、stats 公开计数。
5. **T63**：详情 API、统一 404、双语正文。
6. **T64/T65**：列表页与 Markdown 阅读页；T65 单独批准渲染依赖与安全方案。

本设计**不包含任何 Alembic 迁移**；T61 的字段/迁移另行审批。

---

## 9. 决策记录（2026-12-09 维护者授权按建议执行）

维护者同意按建议采纳以下八项决策，实施细则按 §2–§6 执行。本记录只冻结笔记接口与内容安全契约，**不构成 T61–T65 的实施授权**；各任务仍按自身前置条件（公开策略与迁移批准、接口批准、渲染依赖批准）单独确认后落地。

| 编号 | 事项 | 决策 | 影响 |
|------|------|------|------|
| D1 | 阅读笔记与作者文章是否分表 | **v1 复用 Note；公开逐条显式授权；若编辑核实需要不同实体，T61 前拆分**（§2） | T61 |
| D2 | 公开字段与谓词 | **`visibility` + `published_at` + `summary_*`；公开 = public + reviewed + `published_at` 非空且不晚于今天；无正文不阻止公开**（§3） | T61/T62/T63 |
| D3 | 列表/详情响应 | **列表 NoteSummary 不含正文；详情 NoteDetail 含双语 Markdown；私有与不存在统一 404**（§4） | T62/T63 |
| D4 | 检索、排序与分页 | **q 只搜标题；published_at DESC + id ASC；limit 默认 20、上限 100；列表始终信封**（§4.1） | T62 |
| D5 | Markdown 安全策略 | **不渲染原始 HTML；链接/图片协议白名单；react-markdown + 自定义组件为建议**（§5） | T65 |
| D6 | 缺译与空正文 | **缺译显示另一语言 + 明确提示；两种正文都空显示“暂无正文”；不自动翻译**（§6） | T65 |
| D7 | 分类/关联是否公开 | **v1 不暴露 category/period/关联数组，不做分类体系；order 只作内部序号**（§2、§4） | T62/T63/T64 |
| D8 | stats.notes 口径 | **只统计公开记录；迁移前保持 0，不得泄露私有一行**（§4.3） | T62 |

### 9.1 实施边界

1. **默认私有**：T61 新增列全部安全默认（`visibility='private'`、`published_at=NULL`），不回填、不自动公开旧记录。
2. **单一谓词**：列表、详情、stats 共用 §3.2 的公开谓词；禁止复制过滤条件。
3. **统一 404**：私有、草稿、无日期、未来日期、不存在均返回同一 404，不泄露标题/日期/正文。
4. **列表最小化**：NoteSummary 不含正文、`state`、`visibility`、`order`、`category`、`period`、关联 ID；摘要只由编辑提供。
5. **日期独立**：`published_at` 只表示真实发布日期；`order` 永不用于排序或展示。
6. **渲染安全**：原始 HTML 不执行；链接/图片协议白名单；外链统一 `rel`；依赖由 T65 批准并仅详情路由懒加载。
7. **缺译不冒充**：缺英文/中文译文显示另一语言 + 明确提示；两种正文都空显示“暂无正文”。
8. **实施顺序**：T20 数据基线 → T61 公开字段/迁移 → T62 列表 → T63 详情 → T64/T65 页面与渲染。

---

## 10. 风险与回滚

| 风险 | 缓解 |
|------|------|
| 误公开阅读笔记/私有内容 | 默认私有；公开需 visibility+reviewed+日期；单一谓词；T61 安全默认；出现误公开立即关闭公开端点 |
| 通过 ID/搜索/stats 探测私有存在性 | 私有与不存在统一 404；列表/stats 只查公开；q 只搜标题；不返回私有计数 |
| 用 order 代替发布日期 | `published_at` 独立字段；排序/展示只用它；`order` 不对外 |
| Markdown XSS/危险链接 | 不渲染原始 HTML；协议白名单；统一外链属性；§5.7 测试向量；失败回退纯文本 |
| 外部图片版权/隐私 | 只允许已核实来源；注明许可；生产拒绝 http 图片；必要时代理另立方案 |
| 缺译被误显示为完整 | 明确“暂无英文/中文译文”；不自动翻译；T65 测试 |
| 空正文与缺译混淆 | 两种文案；§6.3 状态表 + T65 验收 |
| 迁移误公开旧记录 | 新增列默认 private/null；不回填日期；升级测试；回滚删除列/关闭端点 |
| 分类/关联泄露内部资料 | v1 不暴露 category/period/关联数组；公开响应字段白名单 |
| 渲染依赖体积/许可 | T65 批准版本与许可；仅详情路由懒加载；记录体积 |
| 列表正文泄露 | NoteSummary 不含正文；摘要只由编辑提供，不自动截取正文 |
| 未来日期提前公开 | 公开谓词要求 `published_at <= CURRENT_DATE`；未来日期视为未发布 |

**回滚方案**：本任务只新增设计文档，无代码、无迁移、无部署。后续实施若拆分落地：T61 新增列均可回退；T62/T63 公开端点可整体关闭而不影响数据；已公开记录改回 `visibility='private'` 即从所有公开查询消失。任何数据库迁移均不在 T17 范围内。

---

## 11. 验收走查（实施步骤与验收标准）

| 任务卡条款 | 本设计的证据 |
|------------|--------------|
| 确认阅读笔记与作者文章的关系 | §2：复用 Note，公开逐条授权；旧记录不自动成为文章；版权/校对边界 |
| 区分校对状态、可公开状态和真实发布日期 | §3：`state`/`visibility`/`published_at` 三字段分离；公开谓词；可见性矩阵 |
| 设计标题、可选摘要、双语正文及缺译回退 | §4.1 NoteSummary；§6 标题/摘要/正文回退表；不自动截取/翻译 |
| 约定图片、链接协议、原始 HTML 和外链行为 | §5 链接/图片/原始 HTML/外链规则；§5.7 测试向量 |
| 未公开内容即使知道 ID 也不可读 | §3.2 单一公开谓词；§4.2 统一 404；§7 N5–N9、N12 |
| 不能以 order 代替日期 | §3.1 `published_at` 独立字段；§4.1 按日期排序；§7 N18 |
| 列表不泄露正文 | §4.1 NoteSummary 不含正文；§6.2 摘要不自动截取；§7 N17 |
| 误公开风险可控 | §3.1 默认私有；§10 回滚与关闭端点；T61 安全迁移 |
