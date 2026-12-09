# T11 公共组件职责设计

> **任务状态**：设计完成，待维护者确认。
> **前置条件**：T03 组件结构与重复实现审计、T09 信息架构与路由设计、T10 状态归属与 URL 参数设计。
> **关联文件**：`S/components/`、`S/features/`、`S/pages/`、`S/lib/`

---

## 1. 现状核实（T03 结论复核 + 本设计重读证据）

### 1.1 状态组件两套并存

| 组件 | `S/components/ui.tsx`（活代码） | `S/components/ui/States.tsx`（**零引用**） |
|------|------|------|
| Loading | 硬编码「加载中…」，无 i18n | `t.loading` 国际化 |
| Empty | 硬编码「暂无内容。」 | `t.empty` 国际化 |
| ErrorNotice | 硬编码前缀；**重试按钮无 onClick**（T03 已证实的缺陷） | `t.loadError`，onClick 已绑定 |
| BackLink | `<a href>` 整页刷新；默认标签「返回地图」 | `<a href>` 整页刷新；`t.backHome` |

引用方：`ui.tsx` 被 9 个文件引用（App、7 页面 + 地图页）；`States.tsx` **无任何引用**——纯死代码。

### 1.2 同一实体的三种卡片渲染

| 位置 | 作品行渲染 | 数据来源 |
|------|-----------|----------|
| WorksPage | CJK 编号行：标题 + 英译 + 存世数/总数 + 书体，`/work/:id` | `useWorks(params)` 返回作品摘要 |
| CataloguePage | 纸片行：石徽章 + 标题 + 英译 + 年份 + 书体，`/work/:id` | `useWorks({limit:500})` 同一摘要 |
| PersonDetailPage | 简行：仅标题，`/work/:id` | `usePerson` 内嵌作品摘要 |

三处渲染同一实体（WorkSummary），三种样式，且 CataloguePage 的「石」徽章把存活拓本误标为存世原石（T08 已确认，T51 修正）。

### 1.3 搜索框不一致

MapPage 输入框 38px、`bg-surface-sunken`、焦点环；WorksPage 输入框 34px、`bg-surface`、无焦点态。同一交互两种观感。

### 1.4 事件边界现状

AtlasMap 已遵循正确边界：props `onSelectPlace` 回调 → 页面写 URL（[AtlasMap.tsx:22-27](frontend/src/features/map/AtlasMap.tsx#L22-L27)）。但生命周期按 `places` 数组整体重建（T37/T38 待修）。

---

## 2. 布局层与控件职责

### 2.1 Shell（`S/components/layout/Shell.tsx`）

**职责**：报头（品牌 + 导航 + 语言 + 主题）、主区域 Outlet、页脚。不含业务逻辑。

**数据驱动现状**：导航项来自 `NAV_ITEMS`，语言来自 `LOCALE_OPTIONS`（已验证）。

**主题控件预留**（T25 实施）：报头右侧、语言组旁新增主题切换，数据驱动条目同 `LOCALE_OPTIONS` 模式（options 数组 + `useTheme`）。Shell 不接受主题参数——主题经 Context（T25）全局注入，Shell 只渲染控件。

**导航职责边界**：Shell 不判断"当前栏目归属详情页"——由 NavLink `isActive` 语义决定（T09 §4.3：详情页导航高亮由路由结构自然携带，不做手动映射）。

### 2.2 WorkCard（拟新增 `S/components/WorkCard.tsx`，T45 实施）

**职责**：展示单件作品摘要（标题、年代、书体、实物统计），整卡为作品详情链接。**不发起任何请求**——数据由调用方 hook 提供（T45 验收：无逐卡详情请求）。

**必需属性**：

| 属性 | 类型 | 说明 |
|------|------|------|
| `work` | `WorkSummary` | 后端作品摘要（含 id，`/works/:id` 目标） |
| `locale` | `"zh" \| "en"` | 决定主/副标题语言 |

**可选属性**：

| 属性 | 默认 | 说明 |
|------|------|------|
| `showDate` | `false` | 编年页按年展示；检索页不展示 |
| `showObjectStats` | `true` | 存世数/总数；零实物时整段不渲染 |
| `variant` | `"row"` | `"row"` 列表行 / `"card"` 卡片（书家页关联） |
| `indexLabel` | 无 | CJK 编号（检索页目录感） |
| `className` | 无 | 调用方容器修饰 |

**明确禁止**：
- 不渲染「存世原石」断言——只渲染中性数字（`surviving/总数`），存世载体类型由详情页呈现（T45 验收：仅拓本不得出现"存世原石"字样）。
- 不读 `useParams`、不发请求、不感知 URL。

**数据来源追溯**（T11 验收）：`work.id` → `WorkSummary`（`useWorks`/`usePerson` 响应）→ `/works/:id`。三处现有行全部收编为此组件。

### 2.3 PersonCard（拟新增 `S/components/PersonCard.tsx`，T59 实施）

**职责**：书家图录行——姓名、别号、朝代分组归属（T59 原地重构 LibraryPage 分组逻辑，T09 Q1 决策）。

**必需属性**：`person: PersonSummary`、`locale`。
**可选属性**：`dynastyName?: string | null`（分组标题已含朝代时传入用于元信息）、`showDynasty?: boolean`（默认 true）。

**禁止**：不筛选书家范围（查询由 `usePeople` 参数完成，T57）；不发请求。

> **T59/T16 补充（2026-12-09）**：T59 卡片要求展示“可用作品摘要”，T16 D4 在 `PersonSummary` 中提供最多三条 `works_preview`。因此 PersonCard 可以渲染这些预览（带原始角色/确定度标签），但不得写成“代表作”；T11 原“图录内不渲染作品摘要”按此调整，数据仍由调用方传入，卡片不发请求。

### 2.4 PlaceRow（拟新增 `S/features/map/PlaceRow.tsx` 或通用行组件，T36 实施）

**职责**：地点列表行——名称、英文名、行政归属、实物数（`object_count`，T33 后端补齐）、类型、缺坐标提示、整行可点（→ `/places/:id`）。

**必需属性**：`place: PlaceSummary`、`locale`。
**可选属性**：`selected: boolean`（T39 高亮）、`showCoords: boolean`（默认 true，访碑页显示经纬度+待核标记）。

**禁止**：不做地图聚焦（聚焦由选中事件链触发，T39）；不发逐行请求。

### 2.5 SearchBox（拟新增 `S/components/SearchBox.tsx`，T36 实施，含 WorksPage 收编）

**职责**：受控关键词输入——label/aria、双语 placeholder、统一高度与焦点态。**只渲染输入**，筛选写入由调用方经 T27 工具完成（T10 §3：文本逐键 replace、失焦 push 终态）。

**必需属性**：`value: string`、`onChange: (v: string) => void`、`placeholder: string`、`ariaLabel: string`。
**可选属性**：`debounced?: boolean`（true 时 onChange 每键触发，调用方决定何时落 URL——工具内不猜）。

**禁止**：不直接写 URL（保持组件纯展示，回调交给页面）；不内嵌筛选提交按钮（表单归属页面）。

**收编范围**：MapPage 与 WorksPage 两处现输入框；PersonCard/NotesPage（未来）同样使用。统一为 38px 高、`font-zh`、焦点环样式（与 MapPage 现样式一致，其焦点态更完整）。

### 2.6 地图与编年视图的事件边界（同页面内）

| 视图 | 组件 | 边界契约 |
|------|------|----------|
| 地图 | AtlasMap（T38 后：init/update/destroy 分离） | **只回调不写 URL**：`onSelectPlace(placeId)`、`onViewBounds(bounds)`（T42）。页面持有所有 `setSearchParams` 调用 |
| 三维编年（T53–T56 拟新增 Timeline3D） | 同上 | `onSelectWork(workId)`、`onRotate(year)`（浏览态，replace）。页面写 URL；视图不直接 import router |
| 传统列表（CataloguePage） | 无独立组件 | 页面内直接渲染——列表无交互边界需求，无需组件化 |

**铁律**：feature 组件（`S/features/**`）不出现 `useSearchParams`/`navigate` 导入。全部经 props 回调冒泡到页面。这条边界把"视图"与"URL 状态"解耦，是 T39/T42/T54 三个高复杂度任务共同的结构前提。

---

## 3. 状态组件去留决策

### 3.1 选定方案：ui.tsx 收编国际化，States.tsx 删除

**理由**：
1. States.tsx 零引用——删除死代码无损（T22 范围：合并 + 修重试）。
2. ui.tsx 的组件被 9 处引用，合并方向必须是活代码侧，避免大迁移。
3. ui.tsx 已有的通用组件（Button/Tag/Badge/Pane/Section/Fact）都在同一文件——状态组件并入同文件保持单一入口。

**实施契约（T22）**：

| 组件 | 改动 | 兼容出口 |
|------|------|----------|
| Loading | 硬编码→`t.loading` | 接受 `label` 覆盖（States 现有行为保留） |
| Empty | 硬编码→`t.empty`；参数加可选 `detail` 副文本（T10 §9.2 数据驱动空态需要回显筛选条件——空态组件接受 `detail?: string` 由页面组织当前参数摘要传入） | `label` 参数不变 |
| ErrorNotice | **绑定 onClick**（修缺陷）；前缀→`t.loadError`；按钮标签 `t.retry` | 签名不变（message/onRetry），仅行为修正 |
| BackLink | `<a href>`→react-router `<Link to>`（站内返回不整页刷新，T22 验收）；默认标签改为按路由推导（作品详情→"返回列表"由页面显式传 label，不猜） | `to`/`label` 参数不变 |

**删除清单**（T22 引用确认后）：`S/components/ui/States.tsx` 整文件；`S/components/ui/` 目录随文件删除后取消。

**兼容出口原则**：9 处引用的签名全部不变（`Loading` 无参、`Empty({label})`、`ErrorNotice({message,onRetry})`、`BackLink({to,label})`）——T22 是行为修正，不是 API 破坏。唯一签名变化：Loading/Empty 内部加的 i18n 不改变调用方代码。

### 3.2 去留总表

| 重复项 | 去留 | 去向 |
|--------|------|------|
| States.tsx 四组件 | **删** | T22 并入 ui.tsx（活代码侧收编） |
| 三处作品行 | **统一** | WorkCard（T45），检索页/编年/书家页三处收编 |
| 两处搜索框 | **统一** | SearchBox（T36） |
| BackLink 整页返回 | **修** | T22 改 react-router Link |
| ErrorNotice 未绑定重试 | **修** | T22 绑定 onClick |
| AtlasMap 按 places 整体重建 | **保留回退** | T38 重构；回退路径即当前全量重建（已验证可用） |

---

## 4. 组件树总览

```
S/components/
  ui.tsx            Button/LinkButton/Tag/Badge/Mono/Muted/Pane/Section/Fact
                    Loading/Empty/ErrorNotice/BackLink（T22 国际化+修缺陷）
  WorkCard.tsx      作品行/卡片（T45）
  PersonCard.tsx    书家行（T59）
  SearchBox.tsx     关键词输入（T36）
S/features/
  map/              AtlasMap（回调边界）+ PlaceRow（T36）+ 定位/聚合（T40/T41 后增）
  chronology/       Timeline3D（T53 后增，回调边界同上）
S/pages/            唯一允许 import useSearchParams/navigate 的层
S/lib/
  url-params.ts     T27 参数工具（唯一 URL 读写出口）
  labels.ts         枚举标签（kind 等）
```

**依赖方向**：pages → components/features → lib → api。features 不依赖 pages（回调边界 §2.6）；components 不依赖 api（数据由 props 传入）。

---

## 5. 验收走查

### 5.1 卡片数据来源追溯（T11 核心验收）

从任一 WorkCard 出发：`work.id`（props）→ WorkSummary（useWorks/usePerson 响应）→ `/works/:id`（Link）。三处现有行改革前后各查一次，无逐卡请求（网络面板：无按卡发起请求）。

### 5.2 状态组件收敛

T22 后：`grep -rn "ui/States" src/` 零命中；四组件单一实现；模拟请求失败点击重试一次触发一次 refetch；BackLink 后退不整页刷新（URL 路由接管）。

### 5.3 事件边界

AtlasMap/Timeline3D 的 props 里没有 URL 操作能力（编译期：features 目录 grep `useSearchParams` 零命中）；任一视图内操作只冒泡回调，页面写 URL 后视图收到新 props。

### 5.4 视图与 URL 解耦回归

地图选中→URL→刷新恢复（继承 T10 §8.1）；三维拾取→URL（T54 实施时按同边界接线）。

---

## 6. 待维护者确认事项

| 编号 | 事项 | 建议 | 影响 |
|------|------|------|------|
| Q1 | Empty 加 `detail` 副文本参数（承载 T10 §9.2 的筛选条件回显） | 加——空态回显是数据驱动空态的前置，且不破坏现有调用 | T22 实施 |
| Q2 | BackLink 默认标签不猜（作品页传"返回列表"、地图页传默认） | 不猜——默认标签放进哪个栏目都由页面上下文决定，组件保留 `label ?? t.backHome` 的通用回退 | T22 实施 |
| Q3 | SearchBox 统一取 MapPage 样式（38px+焦点环）还是 WorksPage（34px 无焦点） | MapPage 样式——焦点态更完整，是无障碍验收（T68）的前置 | T36 实施 |
| Q4 | WorkCard `variant: "row" \| "card"` 双形态是否首版必要 | 保留双形态枚举但首版只实现 row——card 形态给书家页（T60）留口，YAGNI 不建未用形态 | T45 实施 |

---

## 7. 风险与回滚

| 风险 | 缓解 |
|------|------|
| T22 合并状态组件影响 9 处引用 | 签名冻结（§3.1），行为修正单独提交可回退 |
| WorkCard 收编改变三处页面布局观感 | variant 机制保 row 形态像素级接近现检索页行；视觉回归由 T68 覆盖 |
| 事件边界铁律与现有代码冲突（AtlasMap 现无 URL 导入，仅 MapPage 有——已合规） | 边界即现状延伸，无重构波次 |
| States.tsx 删除后发现测试引用 | 删除前 grep 确认（本设计已核实零引用含测试） |

**回滚方案**：组件文件按任务独立提交（T22/T36/T45/T59 各自可 revert）；WorkCard 收编不兼容旧行内 JSX 的页面按任务分提交，回滚即恢复页面原 JSX。无数据库、无后端依赖。
