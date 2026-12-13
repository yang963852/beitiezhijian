# 碑帖之间

访碑 · 编年 · 书家 · 笔记

本项目是一个面向书法学习者、研究者和爱好者的个人知识分享平台。「碑帖之间」收录中国历代具有代表性的碑刻、法帖、摹本、拓本、简牍、青铜铭文等实物遗存（统称“碑帖”），帮助用户发现身边或旅途中的碑帖，并了解它们的历史背景、流传故事和相关人物信息。项目坚持真实可信的原则，不以学术研究为目的，而以发现、了解和分享为宗旨。

## 仓库范围

本仓库只包含可以独立运行和复刻的项目本体：

- 前端、后端源码，数据库迁移、测试与合成测试语料；
- 设计/接口文档、部署手册与通用 Nginx/systemd 配置。

仓库**不包含**真实碑帖语料、生产数据库备份、服务器地址与域名解析记录、凭据，或个人部署/运维记录。合成测试数据只用于验证代码路径，不是真实碑帖内容。

想判断项目能否跑起来，只需阅读「快速开始」「验证与测试」「部署到服务器」；其余文档是设计与贡献者文档，不是运行前置。项目当前处于内测阶段。

## 核心功能

当前首版围绕四个主栏目组织：

- **访碑**选省份或海外国家后，地图自动移到相应区域。可按实物类型筛选，或从「找作品」进入检索。只有点击「看我附近」才会申请定位，拒绝定位或未配置地图密钥时仍可浏览列表。
- **编年**列表可从先秦一路向下读到当代。左右滑动或用鼠标拖动顶部朝代轴，点击朝代即可跳读。列表保留原始纪年，按朝代分组并单列待考条目。选择「朝代树」后可横拖旋转，点击大枝近看该朝年轴。小枝标出作品题名与纪年，点击即读详情，返回时保留原位置。仅知朝代或年代待考的作品另列在枝尾。
- **书家**按时代编次。切换到「星图」（`/persons?view=stars`）可按朝代浏览书家，点选星球查看署名作品、人物关系和出处，也可沿关系进入另一朝代。星图只连有关系级引文且两端均在书家图录中的记录，草稿单独标注，星球远近不代表关系强弱。从书家详情进入署名作品，再读相关实物时，标题上方会保留返回该书家的入口。
- **笔记**：阅读作者公开文章，支持中英文 Markdown、标题检索、发布日期与缺译提示。
- **作品检索与详情**：独立的碑帖作品检索入口；作品、实物、地点、人物详情互相跳转，保留年代、来源、署名与馆藏证据。
- **双语与主题**：界面中英文切换、浅色/深色主题，偏好保存在浏览器本地；筛选条件同步到 URL，链接可分享。

> 馆藏信息仅作索引参考，不代表碑刻一定公开展示。请通过官方渠道确认参观信息。

## 技术架构

前后端分离：

- **前端 (`frontend/`)**：React 19 + TypeScript、Vite、Tailwind CSS、React Router、TanStack Query。页面不直接访问数据库，只通过 `/api` 读取数据；筛选状态由 URL 维护。
- **后端 (`backend/`)**：Python 3.12+、FastAPI、Pydantic、SQLAlchemy、Alembic。业务逻辑、校验与数据聚合都在后端完成。
- **数据库**：PostgreSQL 16+ 是碑帖知识的唯一权威来源；结构变更必须通过 Alembic 迁移。
- **类型契约**：OpenAPI 是接口事实源；`frontend/openapi.json` 与 `frontend/src/api/schema.ts` 由脚本生成，禁止手工修改。

## 快速开始

### 前置条件

- Node.js 26（根目录 `.nvmrc`），npm
- Python 3.12+，项目内虚拟环境
- PostgreSQL 16+（本地或隔离测试库）

### 后端

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env          # 填入 DATABASE_URL；不要提交真实凭据
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- 应用入口是 `app.main:app`，不是 `main:app`。
- 健康检查：`GET http://127.0.0.1:8000/api/health`
- 文档页：`http://127.0.0.1:8000/api/docs`
- OpenAPI 规范：`http://127.0.0.1:8000/openapi.json`（不是 `/api/openapi.json`）

### 前端

```bash
source ~/.nvm/nvm.sh && nvm use 26
cd frontend
npm ci
npm run dev
```

开发服务器默认 `http://127.0.0.1:5173`，并把 `/api` 代理到 `127.0.0.1:8000`。

地图为可选能力：在 `frontend/.env.local` 设置 `VITE_TIANDITU_KEY=<你的天地图浏览器 Key>`。没有 Key 时页面显示列表回退，不影响访碑浏览。不要把真实 Key 提交到仓库。

## 验证与测试

前端（`frontend/`，Node 26）：

```bash
npm run lint
npm run format:check
npm test
npm run build
```

后端（`backend/`，已激活项目虚拟环境）：

```bash
pip install -r requirements-dev.txt   # 运行依赖 + pytest/httpx
python -m pytest -q -rs
```

`requirements.txt` 只含运行依赖；`requirements-lock.txt` 是开发环境的精确版本（Windows、Python 3.13，由 `pip freeze` 生成），需要逐包一致时安装它。生产服务器使用 `backend/requirements-prod-lock.txt`（Linux、Python 3.12，仅运行依赖）。

> 后端 `tests/test_api.py` 需要已迁移且有数据的隔离数据库；空库时整组跳过。**跳过不等于通过**。仓库不包含真实语料；可在空测试库执行 `python tests/fixtures/seed_synthetic.py` 写入合成回归数据（仅用于验证代码路径，不是真实碑帖内容），再运行测试。

契约生成（后端已启动）：

```bash
cd frontend
npm run gen:api -- http://127.0.0.1:8000/openapi.json
```

生成后运行 `npm run format:check` 与 `npm run build`；`backend/tests/test_openapi_snapshot.py` 会检查应用规范与快照是否漂移。

## 部署到服务器（内测）

生产环境由 Nginx 托管 `frontend/dist` 静态站点，并把 `/api` 反向代理到 Uvicorn（`127.0.0.1:8000`）。FastAPI 的 `FRONTEND_DIST` 一体化挂载没有 SPA 深链接回退，不能用于生产托管。

完整步骤见 [`docs/DEPLOY.md`](docs/DEPLOY.md)，可直接使用的配置在 `deploy/nginx/beitiezhijian.conf` 与 `deploy/systemd/beitiezhijian.service`，后端运行依赖的 Linux/Python 3.12 精确版本见 [`backend/requirements-prod-lock.txt`](backend/requirements-prod-lock.txt)。要点：

- 前端用 Node.js 26 构建后上传 `frontend/dist`，Nginx 用 `try_files` 回退到 `index.html`。
- 数据库分两个角色：迁移用 owner，运行用只读账号；先执行 `alembic upgrade head`，再启动服务。
- systemd 以 2 个 worker 运行 Uvicorn；`API_DOCS_ENABLED=false`，不要设置 `FRONTEND_DIST`。
- 健康检查必须解析 `/api/health` 的 `database == "ok"`，HTTP 200 不代表数据库可用。

## 环境变量

| 变量                | 位置                      | 必填 | 说明                                                                                  |
| ------------------- | ------------------------- | ---- | ------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | `backend/.env` 或环境变量 | 是   | PostgreSQL 连接串，例如 `postgresql+psycopg://user:pass@127.0.0.1:5432/beitiezhijian` |
| `FRONTEND_DIST`     | 后端环境变量              | 否   | 由 FastAPI 一体化托管前端 `dist` 时使用；生产通常由 Nginx 托管                        |
| `VITE_TIANDITU_KEY` | `frontend/.env.local`     | 否   | 天地图浏览器 Key；缺失时地图降级为列表。Key 应绑定域名并限制配额                      |
| `DB_*`、`CORS_ORIGINS`、`API_DOCS_ENABLED` | `backend/.env` 或环境变量 | 否 | 连接池与语句超时、允许跨域的来源、文档页开关；默认值与说明见 `backend/.env.example` |

示例文件见 `backend/.env.example` 与 `frontend/.env.example`，均不含真实凭据。

## 目录结构

```text
frontend/
  src/api/          # 类型化客户端、查询 hooks 与生成的 OpenAPI 类型
  src/components/   # 共享展示与状态组件
  src/features/     # 地图、三维编年等特性模块
  src/i18n/         # 中英文文案（zh.ts / en.ts）
  src/pages/        # 四栏目与详情页
  tests/            # Vitest + Testing Library
backend/
  app/              # FastAPI 应用、模型、schema、配置
  migrations/       # Alembic 迁移
  scripts/          # 可选的旧版知识库导入工具
  tests/            # pytest 与合成种子夹具
deploy/             # Nginx 与 systemd 部署配置
docs/               # 设计、贡献者文档与部署手册
```

## 地图与三维回退

- 无天地图 Key、脚本失败、超时或 SDK 异常：保留地点列表与重试提示，不阻塞访碑浏览。
- 仅选择朝代树时加载 Three.js。WebGL 2 不可用、上下文丢失或帧率不足时，自动回到二维列表，也可手动重试朝代树。
- 二维列表始终是完整阅读路径；三维是增强视图。

## 已知限制与未验证项

- 仓库不含真实碑帖语料与生产数据库备份；真实数据内容、迁移回退和生产查询计划未验证。
- 真实天地图 Key、瓦片、英文注记与配额未验证；三维真实 GPU 30 FPS、移动端触摸与内存未验证。
- 浏览器验收目前只在 WSL 的 headless Chromium 中完成；Firefox、Safari、iOS/Android 真机未验证。
- 4 核 / 4 GB / 3 Mbps 目标服务器与真实网络未实测；本地测量只作预算参考。
- 搜索、筛选与分页的接口契约由合成数据验证，真实语料的分布与边界仍需维护者复核。
- 英文界面文案与考证类型译名尚未经人工审定；史料字段按原文保留，不自动机器翻译。

任务清单、逐任务证据、本地环境基线与验收截图属于开发过程记录，不随公开仓库发布；仓库只保留源码、复刻文档与设计/贡献者文档。

## 文档索引

- `AGENTS.md` / `AGENTS.en.md`：Agent 与贡献者行动指南
- `docs/ENGINEERING.md` / `docs/ENGINEERING.en.md`：工程思想参考
- `docs/DEPLOY.md`：内测服务器部署手册（Nginx、systemd、数据库角色、备份与回滚）
- `docs/CONTENT-RENDERING.md`：Markdown 内容渲染与移动端溢出的实现说明
- `docs/DESIGN-T09`–`DESIGN-T19`：信息架构、契约与技术设计
- `docs/REFERENCE-zero-to-fullstack.md`：《零到全栈》课程技术对照与借鉴清单（外部参考，中文）
- `前端工程方案.md`：前端信息架构与设计语言提案（设计文档）

> 任务清单、逐任务证据、本地环境基线与验收截图属于开发过程记录，不在本仓库发布。

## 许可证

- **源代码**（`frontend/`、`backend/`、`deploy/`、根目录配置与脚本、项目自有静态资源）：MIT，见 [LICENSE](LICENSE)。
- **文档**（`README*`、`AGENTS*`、`docs/`、`前端工程方案.md`）：CC BY-SA 4.0，见 [LICENSE-DOCS](LICENSE-DOCS)。
- 第三方依赖、字体与外部资源保留各自许可证；分发构建产物时需保留其声明（如 Noto Serif SC、LXGW WenKai 随包附带的许可证文件）。
- 仓库不包含真实碑帖语料；未来发布语料需单独声明版权与许可。

## 贡献与反馈

本项目以个人维护为主。发现错误或希望补充资料，请通过 GitHub Issue 联系维护者。提交代码前请阅读 `AGENTS.md`，使用功能分支、通过测试并发起 PR；不要直接把真实密钥、生产数据或未授权图片提交到仓库。
