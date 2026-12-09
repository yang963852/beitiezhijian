# T09 信息架构与路由设计

> **任务状态**：设计完成，待维护者确认。
> **前置条件**：T02 路由配置审计、T08 需求差距矩阵。
> **关联文件**：`S/App.tsx`、`S/config/navigation.ts`、`S/pages/`

---

## 1. 现状摘要

### 1.1 现有路由（审计基线 T02）

| 路径 | 页面 | 面板归属 | 说明 |
|------|------|----------|------|
| `/` | MapPage | 访碑 | 地图首页，三栏工作台 |
| `/works` | WorksPage | 独立入口 | 碑帖作品检索 |
| `/work/:workId` | WorkDetailPage | 独立入口 | 作品详情 |
| `/object/:objectId` | ObjectDetailPage | 独立入口 | 实物详情 |
| `/place/:placeId` | PlaceDetailPage | 独立入口 | 地点详情 |
| `/catalogue` | CataloguePage | 编年 | 按朝代浏览全部作品 |
| `/library` | LibraryPage | **笔记** | 当前以书家索引充当笔记入口 |
| `/person/:personId` | PersonDetailPage | 独立入口 | 书家详情 |
| `*` | NotFoundPage | — | 404 |

### 1.2 现有导航配置

`NAV_ITEMS` 仅含三项：访碑(`/`)、编年(`/catalogue`)、笔记(`/library`)。**缺少书家栏目**。

`/library` 路由的页面组件为 `LibraryPage`，其内部按人物分组展示，但导航标签写的是「笔记」——**栏目名与实际内容不一致**。

### 1.3 核心问题

1. 四栏目导航不完整：缺书家入口。
2. 笔记栏目名与实际内容不符：`/library` 展示人物，标签却是「笔记」。
3. 作品详情路径 `/work/:id` 与列表 `/works` 不规则（`work` vs `works`）。
4. 编年路径 `/catalogue` 用词不理想，建议 `/chronology`。
5. 书家路径 `/person/:id` 建议改为复数 `/persons/:id`，与栏目 `/persons` 一致。
6. 无 `/notes` 路由，笔记文章列表缺独立入口。

---

## 2. 新路由结构

### 2.1 四栏目主路由

| 栏目 | 新路径 | 旧路径（兼容别名） | 页面 | 说明 |
|------|--------|-------------------|------|------|
| 访碑 | `/` | `/`（不变） | MapPage | 地图首页，双栏布局 |
| 编年 | `/chronology` | `/catalogue` | CataloguePage | 传统列表 + 三维视图 |
| 书家 | `/persons` | `/library` | PersonsPage | 书家图录（替代 LibraryPage 的旧入口） |
| 笔记 | `/notes` | **无**（新栏目） | NotesPage | 公开文章目录 |

### 2.2 详情路由

| 新路径 | 旧路径（兼容别名） | 页面 | 动态参数 |
|--------|-------------------|------|----------|
| `/works/:workId` | `/work/:workId` | WorkDetailPage | `workId` |
| `/objects/:objectId` | `/object/:objectId` | ObjectDetailPage | `objectId` |
| `/places/:placeId` | `/place/:placeId` | PlaceDetailPage | `placeId` |
| `/persons/:personId` | `/person/:personId` | PersonDetailPage | `personId` |
| `/notes/:noteId` | **无**（新路由） | NoteDetailPage | `noteId` |

### 2.3 作品独立检索入口

保留 `/works` 作为作品检索直达入口（从导航或外部链接进入），不设为第五个主栏目。

### 2.4 通配路由

`*` → NotFoundPage，保持不变。

---

## 3. 动态 ID 与 useParams 对应关系

| 路由路径 | useParams 字段 | 实体 | 示例 |
|----------|---------------|------|------|
| `/works/:workId` | `workId` | Work（作品） | `/works/w001` |
| `/objects/:objectId` | `objectId` | Object（实物） | `/objects/o001` |
| `/places/:placeId` | `placeId` | Place（地点） | `/places/p001` |
| `/persons/:personId` | `personId` | Person（书家） | `/persons/p001` |
| `/notes/:noteId` | `noteId` | Note（笔记） | `/notes/n001` |

**命名约定**：
- 路径段使用复数（`works`、`objects`、`places`、`persons`、`notes`），与列表页一致。
- 参数名使用单数（`workId`、`objectId`…），语义明确表示单个实体。
- ID 为字符串类型，由后端稳定分配，前端不自行拼接。

---

## 4. 旧新路径映射表

### 4.1 兼容别名表

| 旧路径 | 新路径 | 兼容方式 | 查询串保留 |
|--------|--------|----------|-----------|
| `/` | `/` | 直通（无变化） | 是 |
| `/works` | `/works` | 直通（无变化） | 是 |
| `/work/:id` | `/works/:id` | **重定向**（replace history） | 是 |
| `/object/:id` | `/objects/:id` | **重定向**（replace history） | 是 |
| `/place/:id` | `/places/:id` | **重定向**（replace history） | 是 |
| `/catalogue` | `/chronology` | **重定向**（replace history） | 是 |
| `/library` | `/persons` | **重定向**（replace history） | 是 |
| `/person/:id` | `/persons/:id` | **重定向**（replace history） | 是 |
| — | `/notes` | 新栏目，无旧路径 | — |
| — | `/notes/:id` | 新路由，无旧路径 | — |
| `*` | `*` | NotFoundPage | — |

### 4.2 重定向规则

- 旧路径通过 React Router 的 `<Navigate>` 或路由级 `loader` 实现 **replace**（不增加历史记录），避免后退时回到旧路径造成循环。
- 查询串（`?q=&dynasty=&province=&…`）在重定向中完整保留。
- 旧路径永久保留重定向，不设过期时间——外部分享链接可能长期存在。

### 4.3 无效地址行为

| 场景 | 行为 |
|------|------|
| 路径匹配但实体 ID 不存在 | 页面渲染 404 视图（如知识库中无此作品），不重定向 |
| 路径不匹配任何路由 | NotFoundPage（现有通配） |
| `/works/` 尾斜杠 | 视为作品列表（React Router 实测行为）；不为此单独造 404 |
| 路径格式错误（如 `/work/` 缺 ID） | NotFoundPage |
| 查询参数含非法值（如 `?year=abc`） | 页面加载，参数由工具解析为空，回退默认值 |

> 区分"路径不存在"与"实体不存在"：前者是路由未定义，后者是路由匹配但数据查不到。实体不存在时仍渲染目标页面布局，主体区域显示 404 文案，导航高亮保持当前栏目——让用户知道自己在哪个栏目下、只是内容不存在。

---

## 5. 跨页面跳转流程

### 5.1 访碑 → 实物 → 作品 → 返回原筛选

```
用户在地图点击标记（地点 P）
  │
  ├─ URL 更新为 /places/:placeId （replace）
  ├─ 地点 PlaceDetailPage 加载
  │    └─ 展示该地点收录的实物列表
  │
  ├─ 用户点击某实物 Object
  │    └─ URL 更新为 /objects/:objectId
  │    └─ ObjectDetailPage 加载
  │         └─ 展示实物详情 + "所属作品"入口
  │
  ├─ 用户点击"所属作品"
  │    └─ URL 更新为 /works/:workId
  │    └─ WorkDetailPage 加载
  │         └─ 展示作品档案
  │
  └─ 用户后退
       └─ 浏览器历史栈自然恢复：/objects/:id → /places/:id → /?…（原筛选）
       └─ 地图筛选条件由 URL 查询串恢复（province、city、q 等）
```

**关键保证**：
- 从地图进入详情再后退，**不丢失原筛选条件**——筛选写在 URL 查询串中，后退即恢复。
- 不使用 `window.history` 手动注入状态，全部依赖 URL 本身可重建。
- 地图选中的地点 ID 写入 URL（如 `/?place=P001`），后退时地图自动聚焦到该地点。

### 5.2 书家 → 作品 → 编年

```
用户在书家列表点击书家 Person
  │
  ├─ URL 更新为 /persons/:personId
  ├─ PersonDetailPage 加载
  │    └─ 展示生平 + 代表作品卡片列表
  │
  ├─ 用户点击某作品 Work
  │    └─ URL 更新为 /works/:workId
  │    └─ WorkDetailPage 加载
  │         └─ 作品详情页"编年"入口
  │
  ├─ 用户点击"查看编年"
  │    └─ URL 更新为 /chronology?year=779
  │    └─ CataloguePage 加载，年份定位到唐代
  │
  └─ 用户后退
       └─ 恢复 /works/:workId → /persons/:personId → /persons
```

### 5.3 笔记 → 作品（跨栏目引用）

```
用户在笔记列表点击文章 Note
  │
  ├─ URL 更新为 /notes/:noteId
  ├─ NoteDetailPage 加载
  │    └─ Markdown 正文中可能引用作品/书家
  │
  ├─ 用户点击文中作品链接
  │    └─ URL 更新为 /works/:workId
  │    └─ WorkDetailPage 加载
  │
  └─ 用户后退
       └─ 恢复 /notes/:noteId
```

---

## 6. 导航配置设计

### 6.1 新的 NAV_ITEMS

```typescript
export const NAV_ITEMS: readonly NavItem[] = [
  { to: "/",          end: true, labelKey: "navMap" },
  { to: "/chronology",            labelKey: "navChronology" },
  { to: "/persons",                labelKey: "navPersons" },
  { to: "/notes",                  labelKey: "navNotes" },
] as const;
```

### 6.2 需新增的 i18n 键

| 键 | 中文 | 英文 |
|----|------|------|
| `navChronology` | 编年 | Chronology |
| `navPersons` | 书家 | Calligraphers |
| `navNotes` | 笔记 | Notes |

> `navNotes` 已存在（当前标签「笔记」），但路由从 `/library` 迁移到 `/notes`。`navCatalogue` 在迁移后可保留或删除——建议保留以备编年页面内引用，实际导航不再使用。

---

## 7. 路由注册方案

### 7.1 新路由注册

```typescript
const router = createBrowserRouter([
  {
    path: "/",
    element: <Shell />,
    children: [
      // ── 四栏目 ──
      { index: true,                element: <MapPage /> },
      { path: "chronology",         element: <CataloguePage /> },
      { path: "persons",            element: <PersonsPage /> },
      { path: "notes",              element: <NotesPage /> },

      // ── 作品检索（独立入口）──
      { path: "works",              element: <WorksPage /> },

      // ── 详情页 ──
      { path: "works/:workId",      element: <WorkDetailPage /> },
      { path: "objects/:objectId",  element: <ObjectDetailPage /> },
      { path: "places/:placeId",    element: <PlaceDetailPage /> },
      { path: "persons/:personId",  element: <PersonDetailPage /> },
      { path: "notes/:noteId",      element: <NoteDetailPage /> },

      // ── 旧路径兼容（重定向，replace history）──
      { path: "catalogue",          element: <Navigate to="/chronology" replace /> },
      { path: "library",            element: <Navigate to="/persons" replace /> },
      { path: "work/:workId",       element: <Navigate to="/works/:workId" replace /> },
      { path: "object/:objectId",   element: <Navigate to="/objects/:objectId" replace /> },
      { path: "place/:placeId",     element: <Navigate to="/places/:placeId" replace /> },
      { path: "person/:personId",   element: <Navigate to="/persons/:personId" replace /> },

      // ── 404 ──
      { path: "*",                  element: <NotFoundPage /> },
    ],
  },
]);
```

### 7.2 重定向查询串保留

旧路径重定向时保留查询串。React Router 的 `<Navigate>` 不自动携带查询串，需在跳转时拼接：

```typescript
// 示例：/work/:workId?q=颜 → /works/:workId?q=颜
function LegacyRedirect({ to }: { to: string }) {
  const search = new URLSearchParams(window.location.search).toString();
  const target = search ? `${to}?${search}` : to;
  return <Navigate to={target} replace />;
}
```

> 在 React Router 7 中，更推荐使用 `loader` 配合 `redirect()` 实现服务端重定向，避免组件渲染闪烁。但首版可用客户端 `<Navigate>` 实现，保持简单。

### 7.3 页面懒加载

所有新页面（`PersonsPage`、`NotesPage`、`NoteDetailPage`）通过 `React.lazy` 懒加载，与现有模式一致。入口 chunk 只含路由骨架。

---

## 8. 验收走查

### 8.1 带筛选链接

**用例**：从访碑地图筛选「陕西 + 关键词「石门」」后分享链接。

```
URL: /?province=陕西&q=石门
```

**验证**：
1. 用户打开链接 → 地图映入陕西范围，列表过滤后显示相关地点。
2. 刷新页面 → 筛选条件保留。
3. 新窗口打开 → 同样结果。
4. 后退 → 回到 `/`（无筛选），不卡在当前筛选页。

### 8.2 详情链接

**用例**：从实物详情跳到作品详情再后退。

```
步骤：/objects/o001 → 点击"所属作品" → /works/w001 → 后退
```

**验证**：
1. `/works/w001` 正确加载作品档案。
2. 后退 → 回到 `/objects/o001`，实物详情完整恢复。
3. 再次后退 → 回到原来进入实物的页面（地图或列表）。
4. 前进 → 重新到达 `/objects/o001` → `/works/w001`，无循环。

### 8.3 错误 ID

**用例**：访问不存在的作品 ID。

```
URL: /works/invalid-id-9999
```

**验证**：
1. 页面渲染 WorkDetailPage 布局，主体显示「未找到该作品」提示。
2. 导航高亮仍在「访碑」（若从访碑进入）或对应栏目——**不跳到 404 通配页**。
3. 用户可返回列表，不困在死胡同。
4. 搜索引擎友好：返回 200 + 页面内 404 提示（而非路由 404），避免误删索引。

### 8.4 旧路径兼容

**用例**：访问旧路径 `/work/w001`。

**验证**：
1. 自动重定向到 `/works/w001`，地址栏更新。
2. 后退不回到 `/work/w001`（replace，不增历史）。
3. 查询串保留：`/work/w001?q=颜` → `/works/w001?q=颜`。

### 8.5 循环防护

**用例**：确认无任何旧路径 → 新路径 → 旧路径循环。

**验证**：所有旧路径均为单向重定向到新路径，新路径不重定向回旧路径。走查表 4.1 确认无环路。

---

## 9. 决策记录（2026-12-09 维护者确认）

维护者同意按建议采纳以下四项决策：

| 编号 | 事项 | 决策 | 影响 |
|------|------|------|------|
| Q1 | `/library` 迁移到 `/persons` 后，`LibraryPage.tsx` 文件是否保留？ | **保留文件**，T59 内部重构其分组逻辑后切换组件引用 | 文件清理交 T59 |
| Q2 | 旧路径重定向用客户端 `<Navigate>` 还是路由 `loader` + `redirect()`？ | **首版用 `<Navigate>` replace**；纯 SPA 无 SSR，两种方式 SEO 效果无实质差别，遇闪烁问题再升级 | 实现交 T28 |
| Q3 | `navCatalogue` 键是否删除？ | **保留**，字典键无维护成本，删键需同步改两份 `Strings` 接口，引入不必要的公开类型变更 | 无影响 |
| Q4 | 笔记是否作为第四导航栏入口？ | **指向 `/notes`**，与 T29/T64 定义一致；页面未就绪时显示真实建设状态（§7.3），不推迟入口 | T29、T64 |

---

## 10. 风险与回滚

| 风险 | 影响 | 缓解 |
|------|------|------|
| 旧路径重定向遗漏查询串 | 分享链接筛选丢失 | 验收用例 8.4 覆盖；T67 深链接验收复验 |
| 栏目迁移后外部链接失效 | 外部引用 404 | 永久保留重定向，不设过期 |
| 旧路径 → 新路径 → 旧路径循环 | 后退死循环 | 所有重定向单向，新路由不指回旧路由 |
| 实体 ID 不存在时误用通配 404 | 用户丢失导航上下文 | 详情页内 404 文案，不跳通配页 |

**回滚方案**：路由注册集中在 `App.tsx`，兼容别名集中在路由 children 数组。回滚只需将新路由替换为旧路由表，旧路径自动生效。无需数据库迁移或后端变更。

## 11. T28 实施记录（2026-12-09）

- 路由表抽到 `S/router.tsx`（导出 `routes`），`App.tsx` 用 `createBrowserRouter(routes)`；懒加载页面集中在 `S/pages/lazy-pages.ts`，旧路径组件在 `S/components/LegacyRedirect.tsx`。测试用 `createMemoryRouter(routes, …)` 复现真实路由。
- `LegacyRedirect` 使用 `useLocation()` 的 `search/hash/state` 与 `useParams()`，`<Navigate replace>`；不读 `window.location`，MemoryRouter 下可测。六条旧路径全部单向重定向，无环。
- 详情页区分 `ApiError.status === 404` 与网络/5xx：404 在详情页内渲染「未找到该记录」并给出所属列表出口（作品→`/works`、实物/地点→`/`、书家→`/persons`），不显示重试；其他错误保留 `ErrorNotice` 重试。QueryClient 对 4xx 不自动重试，对网络/5xx 保留一次自动重试。网络失败在 `api/client.ts` 转为 `ApiError(0, 本地化文案)`，`ApiError.toString()` 只返回消息，避免把类名或 TypeError 暴露给用户。
- 路由 chunk 加载失败：根路由声明 `errorElement: <RouteErrorView />`。React Router 会先创建自己的根错误边界，仅靠外层 class 边界接不到 lazy import 失败；根 errorElement 才能渲染本地化的「页面资源未能载入」与重新载入按钮。
- `/notes` 与 `/notes/:noteId` 注册为真实建设状态占位页（不伪造正文），T64/T65 替换。
- 站内链接统一改为复数新路径；`NAV_ITEMS` 同步改为四栏目（`/`、`/chronology`、`/persons`、`/notes`），T29 在此基础上做悬浮导航、当前栏目归属与设置入口。
- 验收测试 `F/tests/routing.test.tsx`：六条旧路径查询串保留、后退跳过旧路径、通配 404、实体 404 与 502 可重试、五个动态参数名对应正确端点、笔记占位页。共 16 项。

## 12. T29 实施记录（2026-12-09）

- `NAV_ITEMS` 四项与文案键：访碑 `/`、编年 `/chronology`、书家 `/persons`、笔记 `/notes`。`match` 前缀决定详情页归属：`/works`、`/objects`、`/places` 归访碑；`/persons/:id`、`/notes/:id` 随前缀归书家/笔记。`activeNavItem(pathname)` 是唯一判定函数，`/` 精确匹配，其余按路径段前缀，避免 `/notes-x` 误命中。
- Shell 用 `Link` + `aria-current="page"` 渲染（不再依赖 NavLink 的 `isActive`），保证任何路径最多一个当前项；未知路径无当前项。
- 响应式：窄屏品牌与设置一行、四栏目导航独占第二行；导航采用左对齐 + 横向滚动（不用 `justify-center`，否则英文标签溢出时首项会被裁掉且无法滚回）；`sm` 以上恢复单行。玻璃报头用 `.glass`，`@supports not (backdrop-filter)` 时回退不透明面板。
- 当前项判定对 pathname 做小写归一化：React Router 路由匹配默认大小写不敏感（`/Chronology` 可进入编年页），导航高亮必须同样不敏感，避免栏目页无当前项。
- 设置区为 `role="group"`（`settingsLabel`），内含语言组与主题按钮；DOM 顺序为品牌→四栏目→语言→主题。Tab 依次可达全部控件，Enter 可切换栏目、语言与主题。
- 验收测试 `F/tests/navigation.test.tsx`：11 条路径（含五个详情路径与未知路径）断言恰好一个当前项；Tab 顺序覆盖 8 个控件；Enter 切换栏目/语言/主题。共 13 项。
- 360px 实际宽度、导航是否与标题重叠、触控目标尺寸需真实浏览器复核（本环境无浏览器工具），记录为未验证，交 T68。
