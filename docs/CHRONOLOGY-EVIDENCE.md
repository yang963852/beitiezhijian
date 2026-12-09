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

## T51 重构传统编年列表

### 改动

- `frontend/src/pages/CataloguePage.tsx`：重建为服务端排序/分页的二维列表。
  - 去掉固定 `limit: 500` 与组内按 ID 重排；请求 `page`/`limit=100`，
    第 501 条通过翻页可达。
  - 按服务端顺序分组；每个朝代内先显示数值年代作品，再显示
    「年代待考 / 仅朝代」子组（不把 dynasty/unknown 放到虚构年份）。
  - 复用 `WorkCard`（T45），移除仅凭 `surviving_object_count` 标「石」的逻辑。
  - 列表始终可用；T53 之后三维入口失败时回到同一列表。
- `frontend/src/lib/url-params.ts`：新增编年参数契约 `year/dynasty/q/page`；
  `year` 按 T10 只接受正整数，非法值删除。
- `frontend/src/lib/chronology.ts`（新增）：URL `year` → T50 窗口
  `year_start/year_end`（±25 年展示尺度）；`workChronology` 优先使用服务端
  `chronology` 块，缺失时回退同一 T15 规则。
- `frontend/src/components/Pagination.tsx`（新增）：编年与作品检索共用的分页导航；
  `WorksPage` 改为复用，避免两套翻页语义。
- `frontend/src/i18n/zh.ts`、`en.ts`：新增年份定位、全部年代、待考分组、
  总数与编年搜索文案。
- `frontend/tests/catalogue-page.test.tsx`、`chronology.test.ts`（新增）。

### 设计说明：year 只定位、不筛选

T10 规定 `year` 是定位状态、不进入查询键；T15 规定 T51/T52 把它换算成窗口端点。
本实现将 `year=779` 换算为内部请求 `year_start=754&year_end=804`（半径 25 年），
URL 始终只保留 `year`；清除定位后回到不带窗口的完整列表。年份窗口是展示尺度，
不是用户筛选条件，也不写回 URL。

### 命令与结果

```bash
cd frontend && source ~/.nvm/nvm.sh && nvm use 24
npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；27 个测试文件、248 项通过；build 通过
# CataloguePage chunk 5.37 kB（gzip 2.15 kB），未引入 Three.js
```

### 未验证

- 360/768/1440 浏览器截图与真实滚动/粘性标尺行为未验证（无浏览器工具）。
- 真实语料第 101/501 条、同日/同朝代大集合的分页效果未在持久库验证；
  分页与分组由模拟数据覆盖。
- 待考分组在真实数据中的比例与排序位置未核对。

### 风险与回滚

- 页面重构可能改变旧目录的阅读习惯；朝代标尺、筛选与 `/chronology` 路径保留。
- 回滚本任务提交可恢复原 CataloguePage；URL 参数全部可选，旧链接仍可打开。

### 验收对照

| T51 条款 | 证据 |
| --- | --- |
| 去掉 limit 500、服务端排序 | 测试断言 `page=1&limit=100`、请求不含 `limit=500`；分组不重排 |
| 复用 WorkCard | 页面只渲染 WorkCard；测试检查中性统计 |
| 移除 surviving 标「石」 | 测试断言无「石 / 存世原石」 |
| 保留待考分组 | 「年代待考 / 仅朝代」子组测试 |
| 第 501 条可达 | 分页组件 + API page 信封；T50 第 501 条测试 |
| WebGL 禁用仍可用 | 列表不依赖 WebGL；T53 再验三维回退 |

## T52 编年年份定位与跨页跳转

### 改动

- `frontend/src/lib/chronology.ts`：新增 `chronologyLocation(work)`。
  - `certain`/`approximate` 且年份为正数 → `/chronology?year=Y`；
  - 区间、仅朝代、待考、公元前（T15 §5.4 不支持负年份 URL 定位）→
    `/chronology?dynasty=<id>`；
  - 不把区间端点、朝代起止年或待考记录伪装成“确年”。
- `frontend/src/pages/WorkDetailPage.tsx`：创作年代事实行增加编年入口链接，
  文案区分「定位某年」与「查看该朝代」。
- `frontend/src/pages/CataloguePage.tsx`：
  - 年份定位时请求上限提高到 500，保证 ±25 年窗口内目标作品可定位；
    URL 仍只保存 `year`。
  - 数据就绪后按区间相交查找目标作品（区间作品保留跨度），滚动到视区中部
    并聚焦该行；`scroll-mt-24` 避免被 sticky 导航遮挡；尊重
    `prefers-reduced-motion`。
  - 目标年份不在当前页时显示明确提示，不静默跳转或伪造位置。
- `frontend/src/i18n/zh.ts`、`en.ts`：新增编年入口与年份缺失文案。
- 测试：`chronology.test.ts` 的链接规则、`work-detail.test.tsx` 的年份/朝代
  链接、`catalogue-page.test.tsx` 的区间命中、聚焦与缺失提示。

### 命令与结果

```bash
cd frontend && source ~/.nvm/nvm.sh && nvm use 24
npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；27 个测试文件、255 项通过；build 通过
```

### 未验证

- 真实浏览器中的 smooth scroll、焦点落点、sticky 导航遮挡与后退恢复未实机验证。
- 真实语料中目标年份跨页、密集同年与区间跨窗口的定位效果未在持久库验证。
- 公元前作品仅验证朝代链接，未验证 T10 是否应扩展负年份 URL（本任务不改契约）。

### 风险与回滚

- 详情页只新增链接，不改变日期文案；编年页只在有 `year` 时聚焦。
- 回滚本任务提交即可；URL 仍是 T10 的 `year`/`dynasty`，无接口变更。

### 验收对照

| T52 条款 | 证据 |
| --- | --- |
| `/chronology?year=779` | T51 窗口换算 + 本任务定位测试 |
| 确年用年份、仅朝代用朝代 | `chronologyLocation` 单测与详情页链接测试 |
| 等数据就绪再定位 | `useEffect` 依赖查询结果；测试等待数据后断言聚焦 |
| 不存在年份与历史返回 | 缺失提示测试；URL 由 `useListParams` 恢复 |
| 焦点不被导航遮挡 | `scroll-mt-24` + `scrollIntoView({block:"center"})` |
