# WSL 运行基线（T20）

> 记录日期：2026-12-09
> 基线提交：`5474ad4e`（`dev/wsl`）
> 用途：让另一位执行者在同一 WSL 环境复跑开发、构建与测试；未通过项如实记录。

## 1. 环境

| 项 | 值 | 说明 |
| --- | --- | --- |
| 系统 | WSL2 Ubuntu（Linux 6.18.58.1） | 非 Windows 工作区 |
| Node | v24.23.0（nvm） | 根目录 `.nvmrc` = `24`；登录 shell 默认 v26.14.0，必须先 `nvm use` |
| npm | 11.21.3 | 随 Node 24 |
| Python | 3.12.3 | 项目要求 3.12+ |
| 后端虚拟环境 | `backend/.venv` | 本次删除残缺目录后重建，未复用 Windows 环境 |
| PostgreSQL | **不可用** | 系统未安装，无 sudo 密码，也未使用 Docker；无生产库连接 |
| 浏览器自动化 | **不可用** | 未安装 Playwright 等工具，视觉首屏与控制台未验证 |

## 2. 依赖安装

```bash
source ~/.nvm/nvm.sh && nvm use 24
(cd frontend && npm ci)                      # 退出码 0，node_modules 约 232 MB

python3 -m venv backend/.venv                # 原 .venv 仅有 include/，无解释器
backend/.venv/bin/pip install -r backend/requirements.txt   # 退出码 0
```

未修改系统全局 Node、pip 或 PostgreSQL 配置。

## 3. 检查命令与结果

前端（Node 24，`frontend/`）：

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `npm run lint` | 0 | 通过 |
| `npm run format:check` | 1 | **未通过**：17 个既有文件不符合 Prettier（`eslint.config.js`、`openapi.json`、`src/components/ui.tsx`、`src/features/map/view.ts`、`src/i18n/en.ts`、`src/i18n/index.tsx`、`src/i18n/use-locale.ts`、`src/lib/labels.ts`、`src/main.tsx`、`src/pages/MapPage.tsx`、`src/pages/ObjectDetailPage.tsx`、`src/pages/PlaceDetailPage.tsx`、`src/pages/WorkDetailPage.tsx`、`src/pages/WorksPage.tsx`、`tailwind.config.ts`、`tests/setup.ts`、`vite.config.ts`） |
| `npm test` | 0 | 4 个测试文件、15 项用例全部通过 |
| `npm run build` | 0 | `tsc --noEmit` + Vite 构建通过；入口 JS 356.09 kB（gzip 113.77 kB），入口 CSS 23.42 kB（gzip 5.86 kB） |

后端（`backend/.venv`，`DATABASE_URL` 指向不可达地址，用于确认跳过路径）：

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `python -m pytest -q -rs` | 0 | **14 项全部跳过**（`tests/test_api.py:36` 模块级 fixture：数据库为空/不可达）。跳过不等于通过 |
| `python -m uvicorn app.main:app ...` | 运行中 | `/api/health` 200；`/openapi.json` 200；`/api/openapi.json` 404 |

数据库迁移 `alembic upgrade head` **未执行**：本机无可用 PostgreSQL，且仓库不含语料种子数据，无法复现后端 14 项 API 测试。按任务卡拆分条件，后端验收留给具备隔离测试库的环境；前端模拟用例已独立验证。

## 4. 开发服务与首屏

```bash
# 终端一
(cd backend && DATABASE_URL='postgresql+psycopg://invalid:invalid@127.0.0.1:9/invalid' \
  .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000)

# 终端二
source ~/.nvm/nvm.sh && nvm use 24
(cd frontend && npm run dev -- --host 127.0.0.1 --port 5173)
```

| 请求 | 结果 |
| --- | --- |
| `GET http://127.0.0.1:5173/` | 200，返回 Vite 入口 HTML |
| `GET http://127.0.0.1:8000/api/health` | 200，`{"status":"ok"}` |
| `GET http://127.0.0.1:8000/openapi.json` | 200，OpenAPI 3.1.0，13 条 GET 业务路径 |

首屏视觉、浏览器控制台警告与网络瀑布**未验证**（无浏览器工具）；数据页面因无数据库只能渲染错误/空态。

## 5. 基线中已确认的既有问题（不在 T20 修复）

1. `frontend/tailwind.config.ts` 未被 Tailwind CSS v4 加载：构建产物只有默认 `--color-black`，`text-ink`、`bg-surface`、`font-zh` 等自定义令牌类均未生成。交由 T24 处理。
2. `format:check` 的 17 个文件不符合格式，属既有状态，不在 T20 顺手修复。
3. 开发脚本 `scripts/gen-api.mjs` 默认请求 `/api/openapi.json`，实际规范地址为 `/openapi.json`。交由 T21 处理。
4. 后端测试依赖已导入语料的 PostgreSQL；空库或连接失败时整模块跳过。需要独立测试库与种子数据才能执行真实 API 验收。

## 6. 复跑结论

- 同一 WSL 环境可按第 2、3 节命令复现依赖安装、前端检查结果与后端跳过行为。
- 前端构建、Lint、15 项测试可复现通过；格式检查与后端 14 项测试未通过/未执行，原因已列明。
- 视觉与浏览器运行时未验证，不将 HTTP 探活等同于页面验收。

## 7. 2026-12-10 更新：Node 26 运行基线

根目录 `.nvmrc` 已由 `24` 切换为 `26`，`frontend/package.json` 的
`engines.node` 要求 `>=26.0.0`。Node 26 默认启用的内置 Web Storage 会在未提供
`--localstorage-file` 时让 `globalThis.localStorage` 为 `undefined`，并遮蔽
jsdom 注入的同名全局，导致 Vitest 用例失败；`frontend/vite.config.ts` 已通过
`test.execArgv` 向测试进程传入 `--no-experimental-webstorage`，改用 jsdom 实现。

Node v26.14.0（npm 11.21.3）实测：

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `npm ci` | 0 | 安装 402 个包，审计 409 个包，0 漏洞 |
| `npm run lint` | 0 | 通过 |
| `npm test` | 0 | 49 个测试文件、424 项用例全部通过 |
| `npm run build` | 0 | `tsc --noEmit` + Vite 构建通过（约 2.8 s） |
| `npm run dev -- --host 127.0.0.1 --port 5199` | 运行中 | 首屏 `GET /` 返回 200 |

同一配置在 Node v24.23.0 下运行 `npm test` 同样 424 项通过，便于过渡期双版本并行。
第 1—6 节保留为 2026-12-09 T20 的历史环境快照，不再代表当前基线。
