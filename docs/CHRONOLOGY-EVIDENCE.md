# 编年任务验收证据（T50–T56）

> 本文件记录每个任务的改动、命令、实际结果与未验证项。未验证项不当作通过。
> 任务卡与契约见 [FRONTEND-TASKS.md](FRONTEND-TASKS.md)、
> [DESIGN-T15](DESIGN-T15-编年数据契约设计.md)、[DESIGN-T19](DESIGN-T19-三维编年技术设计.md)。

## 环境

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-09 |
| 分支 | `dev/wsl` |
| Node | v24.23.0（nvm，`.nvmrc`=24） |
| Python | 3.12.3（`backend/.venv`） |
| 数据库 | 开发环境无持久 PostgreSQL；T50 用 `pgserver 0.1.4` 启动一次性隔离集群验证 |
| 浏览器/GPU | 无浏览器自动化、无 GPU 真机；三维视觉与 FPS 未验证 |

## T50 编年年份区间查询

### 改动

- `backend/app/chronology.py`（新增）：`derive_chronology` 纯函数，按 T15 §3.1
  五类判定；`valid_year` 拒绝布尔、字符串、0、非整数浮点与超出安全整数的值。
- `backend/app/schemas.py`：`ChronologyBlock` 派生只读块；`WorkSummary` 增加
  `chronology`（`WorkDetail` 继承），默认 `unknown`。
- `backend/app/main.py`：
  - 抽出 `_chronology_sql()` 作为排序、`date_kind`、年份窗口的唯一 SQL 判定点；
    `_work_order` 改用该表达式，避免三处漂移。
  - `GET /api/works` 增加 `year_start`、`year_end`、`date_kind`；窗口全有或全无、
    `year_start <= year_end`，语义错误 400，类型错误 422。
  - `date_kind` 精确匹配 `certain|approximate|range|dynasty|unknown`；与窗口、
    朝代、类别、人物、地点、关键词全部按 AND 组合。
  - 响应摘要与详情回填 `chronology`；`composition_date` 原样保留。
- `backend/tests/test_chronology_contract.py`（新增）：V1–V12 向量、OpenAPI、
  参数校验、SQL 接线、分页第 501 条可达（fake session）。
- `backend/tests/test_api.py`：增加需真实语料的窗口命中、`date_kind` 一致性、
  跨窗口区间与 400 校验用例（无库时跳过）。
- `frontend/openapi.json`、`frontend/src/api/schema.ts`：从本地后端实际
  `/openapi.json` 重新生成，未手改。
- `frontend/src/api/client.ts`：增加 `ChronologyBlock` 类型别名。

### 命令与结果

```bash
# 后端（DATABASE_URL 指向不可达地址；DB 用例跳过，不计为通过）
cd backend && DATABASE_URL='postgresql+psycopg://test:test@127.0.0.1:1/test' \
  .venv/bin/python -m pytest -q -rs
# 77 passed, 42 skipped

# 真实 PostgreSQL（pgserver 一次性隔离集群，合成 V1–V18 + 501 条分页样本）
backend/.venv/bin/python /tmp/verify_t50_pg.py
# 0 failure；覆盖：五类 date_kind 集合、窗口边界/开放区间/公元前/同年密集、
# 跨窗口区间各出现一次、无效参数 400/422、date_kind+窗口 AND、
# 501 条跨页无重复无遗漏、T15 稳定排序、OpenAPI 字段。

# 前端
cd frontend && npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；232 tests passed；build 通过
```

### 未验证

- 真实语料上的 `composition_date` 键分布、`certainty` 取值、年份—朝代范围
  交叉检查（T15 §10.1）未执行；仓库无种子数据，开发环境无持久库。
- `pgserver` 合成数据只验证契约与 SQL 语义，不代表真实碑帖年代结论。
- 生产 PostgreSQL 的 `json` 列性能、索引与大数据量耗时未测。

### 风险与回滚

- 新增参数全部可选、响应字段有默认值；旧请求形态不变。
- 回滚本任务提交即可；无 Alembic 迁移、无数据库结构变更。

### 验收对照

| T50 条款 | 证据 |
| --- | --- |
| 确年、约年、范围、朝代、未知 | `test_chronology_contract.py` V1–V12 + pgserver 合成向量 |
| 区间相交、同年次序、分页 | pgserver 边界/跨窗口/同年用例；第 501 条分页用例 |
| 待考记录入口 | `date_kind=unknown`；`date_kind=dynasty` |
| 实物制作年不混入 | 窗口只读 `Work.composition_date`，未引用 `Object.production_date` |
| 超过 500 条可访问 | page 6/limit 100 返回第 501 条；跨页拼接 501 个唯一 ID |
