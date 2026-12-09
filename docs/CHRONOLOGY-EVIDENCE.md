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
  - 响应摘要与详情回填 `chronology`；合法对象的 `composition_date` 原样保留，
    非对象（数组/标量/null）归一为 `{}` 并由 `chronology` 标为 unknown，
    不返回 500（T15 §8）。
  - `era`/`raw`/`certainty` 只接受 JSON 字符串；`era` 使用含 Unicode 空白的
    trim，避免 PostgreSQL `btrim` 与 Python `strip` 分叉。
  - 年份先转 `double precision` 再判定，与前端 `JSON.parse`/psycopg 的 float
    语义一致；高精度 JSON 小数不会再出现“响应确年、SQL 判无效”的分叉。
- `backend/tests/test_chronology_contract.py`（新增）：V1–V12 向量、OpenAPI、
  参数校验、SQL 接线、非对象日期、非字符串 era、Unicode 空白、详情复制
  `chronology`、第 501 条分页（fake session）。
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
# 89 passed, 42 skipped

# 真实 PostgreSQL（pgserver 一次性隔离集群，合成 V1–V28 + 501 条分页样本）
backend/.venv/bin/python /tmp/verify_t50_pg.py
# 0 failure；覆盖：五类 date_kind 集合、窗口边界/开放区间/公元前/同年密集、
# 跨窗口区间各出现一次、无效参数 400/422、date_kind+窗口 AND、
# 非对象 composition_date、非字符串 era、Unicode 空白 era、高精度年份、
# 501 条跨页无重复无遗漏、T15 稳定排序、OpenAPI 字段。

# 前端
cd frontend && npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；232 tests passed；build 通过
```

### 审查修正（2026-12-09）

- 非对象 `composition_date` 归一为 `{}`，保证作品列表/详情不 500。若维护者
  要求保留原始非法 JSON 证据，需要把响应类型放宽为对象/数组/标量联合，
  属 T13/T15 响应契约变更，应另行批准。
- 高精度 JSON 数字年份采用前端 float 语义（double precision）。若维护者
  选择“入库拒绝此类数据”，需在数据校验/迁移层处理，读取侧无法区分原始精度。
- 这些修正来自独立审计的确认发现；修正后 no-DB 契约测试 89 passed，
  pgserver 边缘向量 0 failure。T15 原文中 `sort=id`、`raw` trim 与 400 文案
  等历史歧义仍待维护者勘误，不在本次擅自改契约。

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
  - 去掉无条件固定的 `limit: 500` 与组内按 ID 重排；默认列表请求
    `page`/`limit=100`，第 501 条通过翻页可达。`year` 定位窗口为单页
    上限 500（保证目标作品尽量落在本页），不是全站固定值。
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
| 去掉 limit 500、服务端排序 | 默认列表测试断言 `page=1&limit=100`；year 窗口单页上限 500 已在证据中说明；分组不重排 |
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

## T53 创建基础 Three.js 圆柱场景

### 依赖授权核对

`docs/DESIGN-T19` §10 已记录 2026-12-09 维护者授权：固定
`three@0.187.0` + `@types/three@0.187.0`，只导入所需命名类，不使用
`examples/jsm`/addons。本任务按该记录安装精确版本，未引入其它依赖。

### 改动

- `frontend/package.json`、`package-lock.json`：`three@0.187.0`（runtime）、
  `@types/three@0.187.0`（dev）。
- `frontend/src/features/chronology/timeline-data.ts`（新增）：年份→高度、
  窗口裁剪、数值组作品、刻度步长、朝代色带；不 import three。
- `frontend/src/features/chronology/theme.ts`（新增）：从 T12 CSS 变量读取
  语义色，缺值回退浅色令牌；`withAlpha`。
- `frontend/src/features/chronology/cylinder-texture.ts`（新增）：1024×2048
  CanvasTexture，背景 + 半透明朝代带 + 年份刻度；早下晚上；跳过年份 0；
  2D 上下文缺失时抛错而不是静默空场景。
- `frontend/src/features/chronology/scene.ts`（新增）：单一开口竖直圆柱
  （半径 1.6、高 6、64 分段）、`PerspectiveCamera` 45°、`WebGLRenderer`
  `antialias:false`/`alpha:true`/`powerPreference:"low-power"`、DPR≤2；
  按需渲染；窄屏自动后退相机；dispose 释放几何/材质/纹理/渲染器并移除 canvas。
- `frontend/src/features/chronology/Timeline3D.tsx`（新增）：React 容器，
  挂载/ResizeObserver/主题更新/卸载清理；只在动态 import 时进入三维 chunk。
- `frontend/src/pages/CataloguePage.tsx`：二维/三维切换；三维需要明确窗口
  （`year` → ±25 年；选中朝代 → 该朝代起止年）；无窗口或结束年未知时提示，
  不加载 three。视图切换不写 URL。
- `frontend/src/api/queries.ts`：`useWorks` 支持 `enabled`，三维窗口未确定时
  不发请求。
- `frontend/src/i18n/zh.ts`、`en.ts`：三维入口/返回/加载/无窗口/开放朝代/
  图例文案。
- 测试：`timeline-data.test.ts`、`cylinder-texture.test.ts`、
  `timeline-scene.test.ts`、`catalogue-3d.test.tsx`（新增）。

### 命令与结果

```bash
cd frontend && source ~/.nvm/nvm.sh && nvm use 24
npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；31 个测试文件、273 项通过；build 通过

# 构建产物（2026-12-09 本次构建）
# Timeline3D-D3wk9Jkc.js  523.09 kB / gzip 131.34 kB；gzip -9 实测 130,108 B
# CataloguePage-BMQMhpay.js 10.36 kB / gzip 3.89 kB
# index-G-v9mTOV.js 370.02 kB / gzip 118.57 kB
dist/index.html 只加载 index-*.js
grep 'Timeline3D' dist/assets/index-*.js        # 无命中
grep -o 'import("[^"]*")' dist/assets/CataloguePage-*.js  # import("./Timeline3D-….js")
grep -l 'WebGLRenderer' dist/assets/*.js        # 仅 Timeline3D-D3wk9Jkc.js
grep -rn 'from "three"' src | grep -v features/chronology  # 无命中
grep -rn 'three/addons\|examples/jsm' src       # 无命中
```

### 未验证

- 桌面/窄屏真实浏览器截图、WebGL2 初始化、CJK Canvas 字体与刻度可读性
  未验证（无浏览器/GPU）。
- 真实设备上的 resize/DPR、圆柱方向观感未验证；仅验证相机 aspect 与窄屏
  距离计算。
- 三维 chunk 包含 three 全量命名导入的部分；523 kB 未压缩 / 131 kB gzip
  在 T19 ≤180 kB gzip 初值内，但未做逐模块 tree-shake 分析。
- 旋转、标签、拾取与性能分别由 T54–T56 实现/验证。

### 风险与回滚

- 三维是可选视图：关闭/隐藏入口即回到纯二维；删除 three 依赖不影响 T50–T52。
- 无数据库/接口变更；回滚本任务提交即可。浏览器可能缓存动态 import 失败，
  T56 记录重试策略。

### 验收对照

| T53 条款 | 证据 |
| --- | --- |
| 按批准版本引入，仅三维模式加载 | T19 F2；构建产物：index 无 Timeline3D，CataloguePage 动态 import，WebGLRenderer 仅在三维 chunk |
| 场景、相机、渲染器、圆柱、刻度、色带 | `scene.ts` + `cylinder-texture.ts` + 单测 |
| 响应尺寸变化，卸载清理 | resize 相机 aspect/窄屏距离；dispose 移除 canvas/释放资源单测 |
| 访碑与纯列表不加载三维主包 | 源码边界 + 构建产物 grep |
| 桌面截图可辨方向 | **未验证**（无浏览器） |

## T54 三维文字布局与点击拾取

### 改动

- `frontend/src/features/chronology/label-atlas.ts`（新增）：最多 120 条标签
  共享一张 ≤2048×2048 CanvasTexture；槽高 64 device px，按 `measureText`
  截断长中英文标题（省略号）；shelf 打包，UV 按 flipY 约定；世界宽高比与
  槽位一致，避免文字拉伸。
- `frontend/src/features/chronology/label-layout.ts`（新增）：纯布局。
  基础角度按优先级（区间 > 确年 > 约年）均分 2π；区间保留跨度并在较晚
  端点放标签；早下晚上；`frontness=cos(angle+rotation) < 0.2` 视为背面；
  同高度标签按角度避让，避不开则隐藏（`hiddenReason=collision`），
  二维列表仍保留全部入口。
- `frontend/src/features/chronology/label-geometry.ts`（新增）：标签/区间条
  各一套合并四边形（4 顶点/2 三角形），BL/BR/TR 绕序保证外法线；输出
  positions/uvs/index 与“三角形→workId”拾取表；隐藏标签不进入几何。
- `frontend/src/features/chronology/labels.ts`（新增）：装入 three，
  共享图集材质；`resolveTimelinePick` 取最近命中——先命中圆柱则返回 null
  （背面/遮挡不穿透），标签/条按 faceIndex 映射唯一 workId；距离接近时
  标签优先、再按 workId 码元序确定；旋转只重建四边形，不重建图集。
- `frontend/src/features/chronology/Timeline3D.tsx`：接入标签层、点击拾取与
  `onSelectWork(workId)`；场景销毁时同步释放标签纹理/几何/材质。
- `frontend/src/features/chronology/scene.ts`：暴露 `cylinderMesh` 供遮挡
  判断；渲染前显式更新世界矩阵；构造失败时清理 canvas/渲染器。
- `frontend/src/pages/CataloguePage.tsx`：三维标签点击跳转
  `/works/:workId`（页面决定导航，视图不 import router）。
- 测试：`label-atlas.test.ts`、`label-layout.test.ts`、`label-picking.test.ts`、
  `timeline-3d-click.test.tsx`（新增），以及 `timeline-scene.test.ts` 的
  构造失败清理用例。

### 命令与结果

```bash
cd frontend && source ~/.nvm/nvm.sh && nvm use 24
npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；35 个测试文件、298 项通过；build 通过
# 三维 chunk 534.00 kB / gzip 135.03 kB（gzip -9 实测 133,834 B，预算 180 kB）
```

测试覆盖：

- 图集：槽位不重叠、UV/世界比例、120 上限、长标题截断、英文回退、2D 缺失抛错。
- 布局：早下晚上、旋转前后 Y 不变、背面排除、区间条跨度、同年密集避让、
  120 条全部保留 workId、确定性。
- 拾取：faceIndex→workId、先命中圆柱返回 null、未知命中不穿透、同名不同 ID、
  距离并列的确定顺序、真实 three raycast 的正面/背面/旋转/区间条、
  dispose 移除网格。
- 组件：点击可见标签调用 `onSelectWork("w1")`，空白处不触发；构造失败清理 canvas。

### 未验证

- 正面、旋转中、终态截图未生成（无浏览器/GPU）；Canvas 中文纹理在真实设备上的
  清晰度、缺字与字体回退未验证。
- 真实密集窗口的标签可读性、触摸命中区域（4 CSS px 区间条）未真机验证。
- 旋转交互由 T55 接线；本任务只验证布局/拾取数学与组件点击。

### 风险与回滚

- 拾取错误会打开错误作品：隐藏标签不进入几何，最近命中圆柱即返回 null；
  同名由 ID 表区分。异常时关闭三维入口、保留二维列表。
- 回滚本任务提交即回到 T53 的无标签圆柱；T50–T53 不受影响。

### 验收对照

| T54 条款 | 证据 |
| --- | --- |
| 窗口映射到柱面坐标 | `yearToY`/`layoutLabels` 单测；早下晚上 |
| 同年密集、长中英文名 | 120 条密集中测；图集截断/语言回退测试 |
| 复用文字纹理 | 单张共享 CanvasTexture；旋转只重建四边形 |
| 可见面拾取，排除背面/遮挡 | `resolveTimelinePick` + 真实 raycast 测试 |
| 唯一 ID 跳转 | faceIndex→workId 表；组件点击测试 |
| 截图 | **未验证**（无浏览器/GPU） |

## T55 圆柱旋转与二维视图切换

### 改动

- `frontend/src/features/chronology/gesture.ts`（新增）：纯指针状态机。
  - 仅主指针、鼠标左键；`pending → dragging/ignored`；
  - 总位移 ≤5px 视为点击（使用 pointerdown 起点），>5px 水平主导才旋转；
  - 垂直主导交给页面滚动，不旋转；
  - `pointercancel` / `lostpointercapture` 复位且保留当前角度，不锁死；
  - 整宽对应一整圈，角度归一到 [-π, π)。
- `frontend/src/features/chronology/Timeline3D.tsx`：
  - 用 pointerdown/move/up/cancel/lostpointercapture 取代 click；
  - 鼠标按下即捕获，触摸在水平拖动判定后捕获；pointerup 同时监听 window，
    画布外释放也能复位；
  - 拖动时同时更新场景组旋转与标签可见性，且只渲染一帧；
  - 点击（≤5px）才做 raycast 并调用 `onSelectWork`；
  - 新增 `onRotationChange` 回调（浏览态，页面不写 URL）。
- `frontend/src/features/chronology/scene.ts`：canvas `touch-action: pan-y`、
  `user-select:none`，保留纵向页面滚动。
- `frontend/src/pages/CataloguePage.tsx`：三维容器 grab 光标；切换回二维时
  同一 `year`/`dynasty` 窗口保留，T52 聚焦逻辑重新定位同一作品；
  「返回二维列表」按钮可键盘访问。
- `frontend/src/i18n/zh.ts`、`en.ts`：三维操作提示补充“拖动可旋转”。
- 测试：`gesture.test.ts`（新增）、`timeline-3d-click.test.tsx` 扩展拖动/
  取消/旋转回调、`catalogue-3d.test.tsx` 增加切回二维保留年份与焦点。

### 命令与结果

```bash
cd frontend && source ~/.nvm/nvm.sh && nvm use 24
npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；36 个测试文件、307 项通过；build 通过
# 三维 chunk 536,861 B / gzip -9 134,641 B（预算 180 kB）
```

测试覆盖：

- 点击阈值（≤5px）、水平拖动旋转、垂直拖动不旋转、pointercancel 后可再次点击；
- 非主指针/右键忽略、拖动中不接受第二指针、角度归一；
- 组件层：点击选中、取消后仍可点击、拖动不跳转且触发 onRotationChange、
  空白处不选中；
- 页面层：三维 ↔ 二维切换后 URL 的 year 不变，列表重新聚焦同一作品。

### 未验证

- 真实鼠标/触摸手势、iOS/Android 页面滚动与 pointer capture 行为未真机验证。
- 拖动后的可读性、标签避让的实际观感、惯性（明确不实现）未人工验收。
- 无浏览器截图/录屏。

### 风险与回滚

- 手势冲突时关闭拖动、保留显式二维入口；`pointercancel`/窗口级 pointerup
  防止锁死。
- 回滚本任务提交即回到 T54 的仅点击版本；URL/数据契约不变。

### 验收对照

| T55 条款 | 证据 |
| --- | --- |
| 按下/移动/释放/取消，点击与拖动区分 | `gesture.ts` 单测 + 组件测试 |
| 保留页面纵向滚动与退出入口 | `touch-action:pan-y`；返回二维按钮 |
| 切换保留年代/作品，键盘可访问列表 | URL year/dynasty 不写不改；切回聚焦；按钮可达 |
| 真实手势 | **未验证** |

## T56 三维性能与自动降级

### 改动

- `frontend/src/features/chronology/fps.ts`（新增）：
  - `startFpsProbe`：入口连续渲染 3 秒，`fps=(frames-1)*1000/span`；
    低于 24 FPS 只触发一次降级，不自动重试。
  - `FrameRateMonitor`：3 秒滚动窗口；长于 1 秒的间隔视为空闲/暂停并
    丢弃旧样本（手指停顿、页面隐藏不计入 FPS），3–24 FPS 的慢帧仍会计入。
- `frontend/src/features/chronology/webgl-support.ts`（新增）：不 import three
  的 WebGL2 预检；临时上下文用 `WEBGL_lose_context` 立即释放。
- `frontend/src/features/chronology/Timeline3D.tsx`：
  - 进入三维后运行入口探测；探测统计通过 `onFrameStats` 输出。
  - 拖动改为 RAF 合并：pointermove 只记录目标角度，下一帧统一更新标签/
    场景并渲染，避免每次移动重建几何。
  - `webglcontextlost` 阻止默认恢复并回调 `context-lost`；页面回到二维列表。
  - `visibilitychange=hidden` 暂停探测/采样并取消待执行 RAF；恢复只按需渲染，
    不自动重跑探测。
  - 卸载时取消探测、RAF、visibility/contextlost 监听，再释放标签与场景。
- `frontend/src/features/chronology/labels.ts`：
  - 预分配 120 个四边形的 BufferGeometry；旋转时原位写入顶点/UV/索引并
    设置 drawRange，复用几何与材质，不反复创建/销毁（T56 步骤 2）。
- `frontend/src/pages/CataloguePage.tsx`：
  - 进入三维前调用 `supportsWebgl2()`；不支持时提示“已使用二维列表”，
    不加载 three。
  - 三维窗口确定后预取前后相邻窗口数据（仅写 Query 缓存，不常驻纹理）；
    当前窗口与相邻窗口共用同一缓存键规则。
  - 失败提示区分 WebGL2 不可用、上下文丢失、低帧率与一般加载失败；
    回退后保留 `year`/`dynasty`/`q`/`page` 与二维列表定位。
- `frontend/src/api/queries.ts`：`prefetchWorks` 供相邻窗口预取。
- 资源上限（T19 §8.1）：圆柱 64 分段、DPR≤2、圆柱纹理 1024×2048、
  标签图集 ≤2048×2048、标签 ≤120、无阴影/后处理/addons。
- 测试：`fps.test.ts`、`webgl-support.test.ts`、`timeline-lifecycle.test.tsx`
  （新增）、`catalogue-3d.test.tsx` 增加 WebGL2 不可用/低帧回退/相邻预取、
  `label-picking.test.ts` 增加几何/材质复用断言。

### 命令与结果

```bash
cd frontend && source ~/.nvm/nvm.sh && nvm use 24
npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；39 个测试文件、322 项通过；build 通过
# 三维 chunk 539,293 B / gzip -9 135,433 B（预算 180 kB；审查修正后的最终构建）
# dist/index.html 仅加载入口；CataloguePage 动态 import Timeline3D；
# WebGLRenderer 仅出现在 Timeline3D chunk。
```

测试覆盖：

- 60 FPS 探测通过并报告一次；10 FPS 探测降级一次；取消探测不报告。
- 滚动窗口：空闲 10 秒不误判；健康窗口通过；低帧只降级一次。
- WebGL2：支持时释放临时上下文；不支持/异常返回 false。
- 生命周期：10 次 mount/unmount 后 10 个渲染器各 dispose/forceContextLoss 一次，
  RAF 归零，canvas 移除，window/document 监听成对移除；StrictMode 双挂载
  也完整清理；contextlost 只回调一次且 `preventDefault`。
- 页面：WebGL2 不可用不 import 三维；低帧回退到同年份列表并保留 URL/聚焦；
  打开三维时预取 [703,753] 与 [805,855] 两个相邻窗口。
- 标签：旋转复用同一 BufferGeometry 与材质。

### 未验证（真机缺口）

- 未在指定桌面设备（1440×900、Chrome/Firefox、集显/独显）记录稳定 FPS，
  **不能宣称达到 30 FPS**；也未记录 GPU 内存、首帧、纹理上传与上下文丢失
  的真实表现。
- 移动端触摸滚动、pointer capture、Safari/iOS 行为未验证。
- 真实 120 标签密集窗口的 draw calls、纹理内存与字体清晰度未实测；理论
  纹理约 27 MB（圆柱 ~11 MB + 图集 16 MB），接近 T19 的 32 MB 上限。
- 相邻窗口预取在真实 3 Mbps 网络下的收益与额外请求成本未测。
- 页面隐藏/恢复、可见性变化只做代码路径审查，未实机触发。

### 风险与回滚

- 低帧/上下文丢失/无 WebGL2 时默认二维；用户可手动重试三维，不自动循环。
- 若真机 FPS 不达标，先降低标签数/图集尺寸/DPR 或关闭三维入口；二维列表
  与所有数据不受影响。
- 回滚本任务提交即回到 T55 的按需渲染版本；无数据库/接口变更。

### 验收对照

| T56 条款 | 证据 |
| --- | --- |
| 分段/像素密度/纹理尺寸限制 | 64 段、DPR≤2、1024×2048、≤2048²、≤120 标签 |
| 当前与相邻窗口读取、复用几何/材质 | 相邻窗口预取测试；旋转复用 BufferGeometry/材质测试 |
| 离开释放纹理/监听/渲染器/RAF | 10 次进出 + StrictMode + RAF 归零测试 |
| 无 WebGL/上下文丢失/低帧回退 | 预检/contextlost/低帧页面测试 |
| 桌面 30 FPS 记录 | **未验证**（无浏览器/GPU） |
| 低性能设备回到同年份列表 | 页面低帧回退测试；真实设备未验证 |

### T56 审查修正（同一任务后续提交）

- 场景只释放圆柱自身的几何/材质/纹理；标签层由 `TimelineLabels.dispose()`
  单独释放，避免遍历子节点造成双重释放。
- 标签/区间条显式 `renderOrder`（条 1、标签 2），透明网格不写深度。
- 每次进入三维创建新的 React.lazy 类型，避免 lazy 永久缓存失败的 promise；
  浏览器 ESM 层仍可能缓存失败，用户可刷新页面（已在注释中说明）。

## 第二轮独立审计修正（T50–T56）

独立审计在 T50–T56 提交后确认了以下问题，已修复并补测试；其余为需维护者
裁定的契约/真机事项，未擅自改冻结设计。

### 已修复

- **T50**：非对象 `composition_date` 归一为 `{}`（不再 500）；`era`/`raw`/
  `certainty` 增加 JSON string 守卫；`era` trim 覆盖 Unicode 空白；
  年份先转 double precision，与前端 float 语义一致。详见 T50 审查修正节。
- **T51**：空态统一为 `t.noWorks` + 当前条件回显（不再有年份专属文案）；
  越界页显示“这一页没有结果 / 回到第一页”；朝代计数改为“本页 N 件”；
  移除会抹掉键盘焦点轮廓的 `focus:outline-none`。
- **T52**：作品详情链接追加 `#work-<id>`；编年页优先按 hash 聚焦该作品，
  找不到才退回年份区间；该作品链接文案对约年使用“约 {year} 年”，不丢精度。
  range 仍按朝代定位（区间不是确年），这是保留的保守决策。
- **T54**：近距并列时标签优先于区间条；单边开放区间在窗口边界留 0.12
  世界单位缺口；标签因碰撞隐藏时区间条仍保留，跨度入口不消失。
- **T55**：点击三维标签前先把 `#work-<id>` 写回编年条目（replace），
  从详情返回时可按 hash 重新聚焦同一作品；切回二维保留年份/朝代窗口。
- **T56**：resize 检测 `devicePixelRatio` 变化并重新 setPixelRatio；
  页面重新可见时继续未完成的入口探测，已完成则不自动重跑；
  最终三维 chunk 539,830 B / gzip -9 135,615 B。

### 命令与结果

```bash
cd frontend && source ~/.nvm/nvm.sh && nvm use 24
npm run lint && npm run format:check && npm test && npm run build
# lint/format 通过；39 个测试文件、328 项通过；build 通过

cd backend && DATABASE_URL='postgresql+psycopg://test:test@127.0.0.1:1/test' \
  .venv/bin/python -m pytest -q -rs
# 89 passed, 42 skipped

backend/.venv/bin/python /tmp/verify_t50_pg.py
# 0 failure（V1–V28 + 501 条分页）
```

### 仍需维护者裁定 / 未验证

- **T10 文字**：`year` “仅定位、不进查询键”与 T15 的窗口换算存在字面冲突；
  实现不发送 raw year，但派生的 year_start/year_end 进入请求与查询键。
  建议近期在 T10 §3.2/§8.5 补勘误；未改冻结设计文档。
- **T15 历史歧义**：`sort=id` 的次序、raw 的 trim、400 文案、`date_kind=dynasty`
  与 `dynasty` 参数同名不同义；本次未擅自改契约。
- **T51**：搜索框仍与 WorksPage 重复（T11 SearchBox 未抽取）；`date_kind`
  没有 URL 参数（T10 未定义），待考组仍按排序在列表内呈现。
- **T54**：固定分辨率图集（64 device px 槽、30px 字体）未按 DPR 重排；
  `selectedWorkId` 只通过 `#work-<id>` 在返回时恢复，没有三维内持续高亮。
- **T56**：真机 30 FPS、GPU 内存、纹理上传、触摸滚动、0 帧挂起超时仍未验证；
  24 FPS 只是降级阈值，不等于 30 FPS 验收通过。相邻窗口预取在 3 Mbps 下的
  成本未测。
- **T50**：真实语料分布与 T15 §10.1/§11.7 交叉检查仍需导入生产型语料后执行；
  pgserver 合成向量不等于真实碑帖年代结论。

## 真实语料年代读取修正（dev/windows，2026-12-09）

### 问题

真实语料的 `composition_date` 全部使用旧字段 `kind` / `certainty` /
`startYear` / `endYear` / `eraLabel` / `original` / `meaning` / `note`
（189 件作品无一使用 `year` / `range_start` / `range_end` / `era` / `raw`），
而 T15 §3.1 的读取只认现行字段，结果全部作品被派生为 `unknown`：编年页没有
数值锚点，年份窗口与 `date_kind` 筛选形同虚设，页面只能显示“待考”。
这是接口契约与真实数据不匹配，不是数据缺失；未修改数据库，也未回填数据。

### 读取规则（只认明确组合，不从原文推断）

| 旧字段组合 | 派生 |
| --- | --- |
| `kind=single`/`approximate` + `certainty=documented`/`approximate`，且 `startYear` 为单年 | `certain` / `approximate` |
| `kind=range` + `certainty=documented`/`approximate` | `range` |
| `kind=era` 且无 `era` | 取 `eraLabel` → `dynasty` |
| `certainty=disputed` | 不产生数值锚点 → `unknown`（`kind=era` 时为 `dynasty`） |
| `meaning` 为 `publication` / `production` / `colophon` | 非创作年代 → `unknown` |
| `year` / `range_start` / `range_end` 任一为显式 JSON null | 视为现行契约记录，不回退旧字段 |

`main.py` 的排序、`date_kind` 与年份窗口复用同一组表（`LEGACY_KINDS`、
`CURRENT_YEAR_KEYS`、`OTHER_DATE_MEANINGS`），避免 Python 投影与 SQL 判定漂移；
排序的 raw 兜底同时读取 `original`。响应结构与 OpenAPI 未变，生成类型无需重新生成。

### 命令与结果

```bash
# 合成回归库
cd backend && DATABASE_URL='postgresql+psycopg://zhangyang@127.0.0.1:5432/bt_windows_test' \
  .venv/Scripts/python -m pytest -q -rs
# 225 passed, 0 skipped

# 真实语料副本
DATABASE_URL='postgresql+psycopg://zhangyang@127.0.0.1:5432/bt_windows_dev' \
  .venv/Scripts/python -m pytest tests/test_api.py -q -rs
# 41 passed, 1 skipped（仅剩“城市数据未补录”）

# 前端（必须 Node 24；本机默认 Node 26 会让 169 项因 localStorage 未定义而失败）
cd frontend && npm run lint && npm run format:check -- --end-of-line auto && npm test && npm run build
# lint / format / build 通过；test 46 个文件 393 项通过
```

真实库逐条核对：SQL 与 Python 判定在 189 件作品上完全一致（certain 104、
approximate 2、range 9、dynasty 40、unknown 34，合计 189，无重叠无遗漏）。
前端曾有 4 项失败集中在 `/notes/:noteId` 的懒加载块（`navigation`、`routing`、
`deep-links`），在未改动的基线提交 924079f1 上同样复现，属既有问题。根因是测试中途
首次加载 `react-markdown` 模块图的冷启动开销超过等待上限，与产品代码无关；
`tests/setup.ts` 预热该依赖后 46 个文件 393 项全部通过，未放宽任何超时。

### 裁定结论（2026-12-10）

维护者要求给出建议并执行。逐条核查真实库后，三项均**保持现有保守映射，不改读取逻辑**；
需要改的是数据而不是代码：

- **旧 `kind=approximate` 且起止年不同（2 条）**：保持 `unknown`，不映射为 `range`。
  - `dazi-yinfujing`（596–658）的 note 写明“馆方日期字段只给出褚遂良的生卒范围，不是
    书写年代”。映射为 `range` 等于把书家生卒当成作品年代，违反领域规则。
  - `zhao-miaoyansi`（1309–1310）的 note 写“馆方定此卷约 1309–10 年”，是真实的作品
    年代区间；但它与上一条**字段结构完全相同**，区别只存在于自由文本 note，而代码不得
    解析原文，因此机器无法区分。
  - 建议交由编辑做**数据订正**：把 `zhao-miaoyansi` 改为显式区间（现行契约
    `certainty=range` + `range_start` / `range_end`），并给 `dazi-yinfujing` 增加显式
    标记（例如为 `meaning` 增设“生卒范围”取值），使两者不再依赖 note 区分。本次未改
    数据库，也未改代码。
- **`certainty=disputed`（6 条）**：保持不产生数值锚点。包含 `cao-quan-bei`（185 / 186
  两说）、`cuan-baozi-bei`（405 / 404）、`lin-tie-ce`（年款存疑）、`yi-he-ming`（传统
  纪年）、`stone-drum-inscriptions`（`kind=era` → `dynasty`）、`yuanan-bei`（92 / 106
  两说）。页面展示原文并标注“年代有争议”，note 保留两说。是否允许“多数说”进入时间轴
  属于产品决策（需要新增“主读法”概念），本次不做。
- **`meaning` 缺失（143 条）**：保持按创作年代处理。抽查 note 提到刻 / 刊 / 拓 / 摹的
  8 条，日期都是作品自身的纪年（如“碑立于龙朔三年”）；只有显式标注 `production`(5)、
  `publication`(1)、`colophon`(1) 的记录被排除。

### 未验证

- 未对生产库执行任何写操作，未做数据回填或迁移。
- 只验证了读取与投影，未校勘年代结论本身是否正确。
- 编年页、三维视图与筛选在真实浏览器中的人工验收本次未做。

### 风险与回滚

- 提交：`f17bb9d2`（后端读取与 SQL 对齐）、`0ac5a442`（前端日期展示）、
  `0ce8861f`（省份名称与城市 / 生卒缺口提示）。三者互相独立，可单独 `git revert`。
- 单独回退 `0ac5a442` 而保留 `f17bb9d2` 时，前端退回本地派生，真实语料会重新
  显示为“待考”（功能退化但不报错）。
- 后续提交：`11db9fea`（本节文档）、`5308cd61`（三项裁定的依据与测试注释），
  以及预热 `react-markdown` 的测试设置提交。三者只涉及文档与测试，不影响运行时
  行为，可单独 `git revert`。
