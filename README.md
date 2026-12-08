# 碑帖之间

碑帖（碑与帖）的知识库与访碑地图：作品、实物、收藏地点、文献出处与书家人物，
前后端分离的全栈实现（React 19 SPA + FastAPI 只读 API + PostgreSQL）。

## 技术栈总览

| 层次 | 采用技术 | 在项目中的职责 |
| --- | --- | --- |
| 前端 | React 19.3 + TypeScript 5.9.3 + Vite 7.3 | React 实现访碑地图、编年、笔记三个页面及作品/实物/地点/书家详情；TypeScript 描述页面使用的数据结构；Vite 提供开发服务并构建供浏览器加载的静态文件 |
| 状态管理 | TanStack Query v5 + React Router 7 | TanStack Query 是服务端状态的唯一入口；筛选与检索状态存于 URL search params，可分享、可刷新；局部 UI 状态留在 hooks |
| 后端 | Python 3.12 + FastAPI + Pydantic v2 | 提供查询 REST API，Pydantic 校验出入参；以 FastAPI 生成的 OpenAPI 文档与前端约定交换字段 |
| ORM | SQLAlchemy 2.0 | 访问 PostgreSQL，声明式模型 + Alembic 迁移 |
| 数据库 | PostgreSQL 16+ | 唯一权威数据源：作品、实物、地点、人物、文献及关联；出处引用通过多态表 `source_refs` 记录 |
| 迁移 | Alembic | 每次数据库结构变更对应一个版本文件，与代码同处一仓评审 |
| 地图 | 天地图 JavaScript API 4.0 | 提供底图；前端从项目 API 获取点位叠加到地图；底图加载失败时降级为纯列表浏览 |
| 契约 | OpenAPI | 后端生成 `openapi.json` 快照，`openapi-typescript` 生成前端 `src/api/schema.ts`，类型由后端单一来源 |
| 样式 | Tailwind CSS v4 | 设计令牌 + 组件样式，与 zh/en 界面文案分离 |
| 测试 | Vitest + Testing Library（前端）/ pytest + httpx（后端） | 覆盖 API 与页面关键交互 |
| 开发环境 | WSL + Node ≥ 24 + 独立 venv | 本地开发，Node 版本由 `.nvmrc` 锁定 |

## 请求路径

```text
浏览器 ──→ Vite 开发代理 / NGINX 生产反代 ──┬── 页面与静态资源 → Vite 构建产物
                                           └── /api/ 请求      → Uvicorn → FastAPI → SQLAlchemy → PostgreSQL
浏览器 ──→ 天地图 API，加载底图
```

开发时由 Vite 将 `/api` 代理到本地后端；生产时由 NGINX 在同一域名提供页面与 API 入口。
后端亦可单进程托管构建产物（`FRONTEND_DIST`），供无 NGINX 环境的一体化部署。

## 前端实现细节

### 路由与页面加载

- React Router 7 的 `createBrowserRouter` 定义路由表；报头 `Shell` 为布局路由，
  页面作为子路由渲染。
- 所有页面经 `React.lazy` 懒加载，入口 chunk 只含路由骨架，页面按需分包。
- chunk 加载失败由 `RouteErrorBoundary`（class 组件，`getDerivedStateFromError`）
  捕获，渲染"重新载入"提示而非白屏；加载中渲染报头骨架占位。

### 服务端状态与筛选状态

- 服务端数据一律经 TanStack Query：`api/queries.ts` 集中编写查询 hooks，
  query key 工厂把筛选参数并入 key（如 `["works", { dynasty, category, q }]`），
  缓存随参数变化。
- 详情 hook 用 `enabled: Boolean(id)` 保证 id 未就绪时不发请求。
- `QueryClient` 默认 `staleTime: 30s`、`refetchOnWindowFocus: false`。
- 筛选与检索状态不存组件 state，写入 URL search params
  （`?dynasty=&category=&q=`、`?q=&province=&kind=`），
  页面用 `useSearchParams` 读写——URL 即唯一数据源，可分享、可前进后退、可刷新。
- 页面不直接 fetch、不做业务数据加工；数据流固定为
  `页面 → hooks → client.ts → /api/*`（只读）。

### 类型化 API 客户端与契约生成

- `api/client.ts` 封装全部后端通信：类型别名全部取自 OpenAPI 生成的
  `schema.ts`，前端类型不会与后端契约漂移；失败抛 `ApiError`，
  携带 HTTP 状态码与后端 detail 消息（区分字符串 detail 与参数校验数组）。
- `npm run gen:api` 运行 `scripts/gen-api.mjs`：从运行中的后端拉取
  `/api/openapi.json`，保存快照后调用 `openapi-typescript` 重新生成
  `src/api/schema.ts`（生成文件勿手改）。

### UI 与国际化

- `Shell` 报头：品牌 + `NAV_ITEMS` 配置驱动的导航 + `LOCALE_OPTIONS`
  配置驱动的中英切换，数据与界面分离。
- i18n 用 React Context（`LocaleProvider` + `useLocale`）：文案以
  `zh.ts` 的 `Strings` 接口为契约，`en.ts` 提供英文；默认中文，选择持久化到
  `localStorage`。
- 后端枚举值（bei/tie、surviving 等）不散落在标记中，统一在
  `lib/labels.ts` 一次性映射为 zh/en 文案。

### 样式系统

- Tailwind CSS v4 经 `@tailwindcss/vite` 插件接入，无独立配置文件；
  设计令牌（朱砂 accent、墨色 ink、纸色 surface、线条 line）与组件样式
  写在 `styles/index.css`。
- 纸纹背景用 SVG `feTurbulence` 噪声 + 双径向渐变模拟手工纸质感；
  正文字体回退链以宋体系列为主，标题用楷体（`font-kai`）。

### 地图模块

- SDK 封装为 `MapAdapter` 接口，天地图 `tianditu.ts` 是其实现：
  官方文档化调用，无逆向工程。
- `loadTiandituSdk` 单次加载：attempt id + `settled` 守卫防止旧回调
  结算新 promise；失败/超时（15s）后清理 script 元素、监听与定时器，
  重试总是发起全新请求。
- `AtlasMap` 按地点集合挂载适配器，`destroy` 时清理 ResizeObserver、
  覆盖物与地图实例；普通重渲染不重新挂载。
- `computeView` 按全部标记的经纬度范围计算中心与缩放（经度跨度按
  纬度余弦修正，zoom 取 `log2(360/span)` 并裁剪到 4–12），
  不以第一个标记定视野。
- 密钥经构建期环境变量 `VITE_TIANDITU_KEY` 注入（公开的浏览器凭据，
  非保密凭据）；无密钥、无坐标或 SDK 失败时自动降级为纯列表浏览，
  检索功能不受影响。坐标按存储的 WGS84 值原样传给服务商，不做 datum 变换。

### 前端测试

- Vitest 4 + jsdom 环境 + Testing Library（react / user-event / jest-dom）；
  覆盖 API 客户端、枚举文案映射、地图视野计算与作品检索页关键交互。

## 前端结构

```
frontend/
├── src/
│   ├── App.tsx            路由（React Router）+ 全局 Provider，页面懒加载
│   ├── pages/             页面级业务：MapPage / WorksPage / CataloguePage / LibraryPage
│   │                      + Work|Object|Place|PersonDetailPage / NotFoundPage
│   ├── features/map/      天地图模块：SDK 加载（单次/失败清理）、适配器、视野计算
│   ├── components/
│   │   ├── layout/Shell   报头导航（访碑/编年/笔记三栏）+ 页脚 + 中英切换
│   │   ├── ui.tsx         共享 UI 组件（Loading 等）
│   │   └── ui/States.tsx  加载 / 空 / 错误等共享状态
│   ├── config/            界面配置：navigation.ts（导航项）+ locales.ts（语言选项）
│   ├── api/
│   │   ├── schema.ts      由 OpenAPI 规范生成（勿手改；npm run gen:api 重新生成）
│   │   ├── client.ts      类型化 HTTP 客户端（ApiError 带状态码与后端消息）
│   │   └── queries.ts     TanStack Query hooks
│   ├── lib/labels.ts      后端枚举 → 界面文案（zh/en）
│   ├── i18n/              界面文案与语言上下文
│   └── styles/            index.css（设计令牌 + 全局样式：纸纹背景、导航、滚动条）
├── tests/                 Vitest + Testing Library
├── scripts/gen-api.mjs    从后端 OpenAPI 重新生成 TS 类型
└── openapi.json           后端契约快照（类型生成的输入）
```

## 后端实现细节

### FastAPI 应用与会话管理

- 应用实例在 `main.py` 创建，文档挂 `/api/docs`；CORS 仅开发环境放开
  （生产由 Nginx 同源代理，不需要 CORS）。
- 会话经依赖注入 `get_session()` 管理生命周期：请求结束 commit、
  异常 rollback、finally close；sessionmaker 设 `expire_on_commit=False`，
  提交后访问已加载对象不再触发多余 SQL（对只读 API 尤其重要）。
- 可选单进程部署：`FRONTEND_DIST` 指向构建产物目录时，
  以 `StaticFiles(html=True)` 挂载到 `/`，API 路由优先。

### SQLAlchemy 2.0 数据模型

- 声明式模型（`Mapped` / `mapped_column`，2.0 风格），14 类实体。
- 设计决策：
  - 主键统一 TEXT 而非自增整数：ID 是跨系统引用的稳定标识符。
  - 历史日期（composition/production/events.date）用 JSONB 存异构块，
    不拆多表。
  - 双语内容用 `_zh` / `_en` 独立列而非 JSON blob，语言回退即列选择。
  - 枚举用 CHECK 约束而非 PostgreSQL ENUM 类型，添加新值只需 ALTER TABLE。
  - `source_refs` 以 `entity_type + entity_id` 多态引用任意实体，
    同时保留到 sources 的真实外键，三元组唯一约束防重复引用。
  - 地点坐标完整性由 CHECK 约束保证（经纬度要么全有、要么全无）。
  - 常用查询路径（work_id、collection_place_id、province 等）建索引。

### Pydantic 响应模型

- 全部响应模型继承 `Omittable` 基类（`model_config = ConfigDict(from_attributes=True)`），
  可直接从 ORM 对象 `model_validate`，无需手写构造代码。
- 内部列名不泄漏给前端；列表用 Summary、详情用 Detail 继承 Summary，
  详情按需加载关联（署名、考证、流传事件、图像、文献来源）。

### 查询端点实现

- 全部端点为 GET，只读、无需认证；参数即查询条件：
  `/api/works`（dynasty / category 正则限于 bei|tie / q 模糊检索 / limit 1–500）、
  `/api/objects`（work_id / object_type / place_id / survival / q）、
  `/api/places`（province / kind / q）。
- 摘要与详情分离：目录只取题名、时代与摘要，进入详情后才取正文及出处，
  避免一次性返回过大数据；作品摘要在构建时统计关联实物总数与存世数。
- 人物详情通过 attributions 反查该人物署名的作品与实物。
- 笔记、人物关系等数据已入库但暂无端点（YAGNI，stored-not-exposed）。

### 迁移与测试

- Alembic 版本文件与代码同仓评审，`alembic upgrade head` 应用结构。
- pytest + httpx（TestClient）覆盖端点；数据库为空时自动 skip，
  裸仓库仍能通过 `pytest -q` 收集。

## 后端结构

```
backend/
├── app/
│   ├── main.py     FastAPI 应用：全部端点与响应组装
│   ├── models.py   SQLAlchemy 声明式模型（作品/实物/地点/人物/文献/出处等 14 类）
│   ├── schemas.py  Pydantic 出入参（工作区摘要与详情分离）
│   ├── db.py       引擎与会话工厂
│   └── config.py   环境配置（frozen dataclass，DATABASE_URL 必填即报错）
├── migrations/     Alembic 版本（结构演进）
├── tests/          pytest + httpx（TestClient 覆盖 API）
├── requirements.txt 依赖：fastapi / uvicorn / sqlalchemy / psycopg[binary] / alembic / pydantic
└── .env.example     DATABASE_URL / FRONTEND_DIST 模板
```

## 数据库

14 张表覆盖全部知识实体（dynasties / works / objects / places / people / sources /
notes / attributions / claims / provenance_events / object_relationships / person_relations /
media / source_refs）。`source_refs` 以 `entity_type + entity_id` 多态引用任意实体，
同一次事务内保存属于同次修订的事实与出处。坐标以普通经纬度字段（WGS84）存储，
未引入 PostGIS——出现明确的空间查询需求时再评估。

## API

FastAPI 按实物编号 / 作品编号 / 地点编号等查询，读取端点覆盖朝代、作品、实物、
地点、文献、书家、统计；OpenAPI 文档是前后端字段约定的唯一来源。

| 端点 | 参数 | 返回 |
| --- | --- | --- |
| `/api/health` | — | 服务可用性探针 |
| `/api/dynasties` | — | 全部朝代（按 sort_order） |
| `/api/works` | dynasty, category, q, limit | 作品摘要（含实物统计） |
| `/api/works/{id}` | — | 作品详情（署名、考证、来源） |
| `/api/objects` | work_id, object_type, place_id, survival, q | 实物摘要（含馆藏地） |
| `/api/objects/{id}` | — | 实物详情（流传、关联、图像、考证、来源） |
| `/api/places` | province, kind, q | 地点摘要（地图标记数据源） |
| `/api/places/{id}` | — | 地点详情（馆藏实物列表、来源） |
| `/api/places/{id}/objects` | — | 该地点的馆藏实物 |
| `/api/sources/{id}` | — | 文献来源元数据 |
| `/api/people` | q | 书家/学者列表 |
| `/api/people/{id}` | — | 书家详情（反查署名作品与实物） |
| `/api/stats` | — | 各表记录总数 |

## 地图

天地图密钥经构建期环境变量 `VITE_TIANDITU_KEY` 注入。密钥是公开的浏览器凭据
（任何打包产物都可被查看），须服务商侧限制域名与配额，不是保密凭据；
未配置密钥时自动降级为纯列表浏览。坐标按存储的 WGS84 值原样传给服务商，不做 datum 变换。

## 本地运行

```bash
# 后端
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # 填入 DATABASE_URL
alembic upgrade head           # 应用结构迁移
uvicorn app.main:app --reload  # http://127.0.0.1:8000，文档见 /api/docs

# 前端（另开终端）
cd frontend
npm install
npm run gen:api                # 后端运行中时重新生成 TS 类型
npm run dev                    # http://localhost:5173，/api 代理到 8000
```

测试：前端 `npm test`（Vitest），后端 `pytest -q`。
构建：`npm run build`（先 `tsc --noEmit` 类型检查再 `vite build`）。

## 环境要求

- Node.js ≥ 24（`frontend/`，版本锁定于 `.nvmrc`）
- Python 3.12+（`backend/`，独立 venv）
- PostgreSQL 16+
