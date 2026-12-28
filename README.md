# 碑帖之间

[English](README.en.md) · [设计与实现](docs/ENGINEERING.md) · [内容写作](docs/CONTENT-RENDERING.md) · [部署与回滚](docs/DEPLOY.md) · [贡献指南](AGENTS.md)

从一件碑帖出发，查它的年代、署名、实物版本和现藏地点。可以在**访碑**中按地区找藏品，在**编年**中按朝代读作品，在**书家**中查人物关系，也可以读**笔记**或通过 `/works` 直接检索作品。

中文是默认页面，地址不带前缀；英文页面独立位于 `/en` 下，可通过页头语言按钮切换。

仓库提供代码、数据库迁移和合成测试数据。真实语料、生产备份、服务器地址和凭据由维护者另行管理。新库列表为空属正常现象。

## 本地运行

准备 [Node.js 26](.nvmrc)、npm、Python 3.12+ 和 PostgreSQL 16+。先创建本地开发库和有建表权限的账号。以下两个终端均从仓库根目录开始。

**1. 后端**　先执行 `cd backend`，首次运行时创建虚拟环境并复制配置。

| 终端 | 创建虚拟环境 | 复制配置 |
| --- | --- | --- |
| PowerShell | `py -3 -m venv .venv` | `Copy-Item .env.example .env` |
| Bash | `python3 -m venv .venv` | `cp .env.example .env` |

修改 `.env` 中的 `DATABASE_URL`，例如 `postgresql+psycopg://user:password@127.0.0.1:5432/beitiezhijian`。系统环境变量优先。其余选项见[配置示例](backend/.env.example)。

在 `backend` 执行以下命令。Bash 下将 `.\.venv\Scripts\python.exe` 换为 `.venv/bin/python`。依赖和迁移只需在初次运行或相关文件变更时更新。

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

打开 [健康检查](http://127.0.0.1:8000/api/health)，确认 `status` 和 `database` 都为 `ok`。另见 [API 文档](http://127.0.0.1:8000/api/docs)和 [OpenAPI](http://127.0.0.1:8000/openapi.json)。

**2. 前端**　在另一个终端执行以下命令。若 PowerShell 限制执行脚本，用 `npm.cmd` 代替 `npm`。

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

打开 [本地站点](http://127.0.0.1:5173/)。Vite 将 `/api` 转给本机 8000 端口。地图可选，在 `frontend/.env.local` 按[示例](frontend/.env.example)填写 `VITE_TIANDITU_KEY` 并重启 Vite。未配置时仍可浏览地点列表。

## 测试与联调

**后端**　在独立终端进入 `backend`，设置环境变量 `DATABASE_URL` 指向新建的**空测试库**。以下命令以 Bash 为例，PowerShell 按上表替换解释器路径。种子只导入一次。空库会跳过 API 测试，[CI](.github/workflows/ci.yml) 要求零跳过。想在页面查看合成数据，可在此终端用测试库启动后端。

```sh
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m alembic check
.venv/bin/python tests/fixtures/seed_synthetic.py
.venv/bin/python -m pytest -q -rs
```

**前端**　在 `frontend` 依次执行 `npm run lint`、`npm run format:check`、`npm test`、`npm run build`。

**接口变更**　重启后端，在 `frontend` 运行 `npm run gen:api`，提交生成的规范与类型，再运行两端检查。

**增量语料导入（维护者）**　真实增量包留在仓库外，结构见 [load_catalogue.py](backend/scripts/load_catalogue.py) 文档字符串。目标库需已有迁移、旧版语料和此前增量包。脚本默认试写并回滚；`--database` 必须与 `DATABASE_URL` 的库名一致，确认输出后再加 `--apply` 提交。生产库写入前须按[部署手册](docs/DEPLOY.md)备份并另行授权。

可在 `insert.notes` 新增笔记，字段见 [Note 模型](backend/app/models.py)。`people_ids`、`works_ids`、`objects_ids` 可关联库中或同包实体。引用放入 `insert.source_refs`，`entity_type` 填 `note`。笔记默认私有，公开条件及链接写法见[内容写作](docs/CONTENT-RENDERING.md)。

```sh
cd backend
.venv/bin/python scripts/load_catalogue.py --catalogue /path/outside/repo/catalogue.json --database beitiezhijian
.venv/bin/python scripts/load_catalogue.py --catalogue /path/outside/repo/catalogue.json --database beitiezhijian --apply
```

## 贡献与许可

通过 [Issues](https://github.com/yang963852/beitiezhijian/issues) 反馈问题。史料订正请附出处，图片请注明授权。代码采用 [MIT](LICENSE)，文档采用 [CC BY-SA 4.0](LICENSE-DOCS)。第三方字体和素材保留原许可，分发时请保留声明。
