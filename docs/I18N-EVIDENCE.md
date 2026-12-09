# T66 全站中英文完整性验收证据

> 记录日期：2026-12-09 · 分支 `dev/wsl` · 基线 `565aca3c`
> 环境：WSL2 Ubuntu，Node 24.23.0（根目录 `.nvmrc` = `24`，先 `nvm use 24`）。
> **本机无可用 PostgreSQL、无语料种子、无浏览器自动化**；真实浏览器视觉、真实双语语料与读屏行为未验证，相关项均标“未验证”。
> 范围：仅 T66。未开始 T67–T72，未改后端、接口、数据库或部署配置。

## 1. 验收命令与结果

前端（`frontend/`，Node 24）：

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `npm run lint` | 0 | 通过 |
| `npm run format:check` | 0 | 通过 |
| `npm test` | 0 | 45 个测试文件、384 项全部通过（基线 44 文件/375 项；新增 9 项 T66 用例） |
| `npm run build` | 0 | `tsc --noEmit` + Vite 构建通过；新增共享块 `localized` 0.77 kB（gzip 0.28 kB），未引入新依赖 |

后端未运行：本任务无后端代码、接口契约或数据库变更。前端错误提示仍可能显示后端返回的原始 `detail`，见 §7、§8。

## 2. 检查方法

- **类型与字典配对**：`Strings` 接口定义在 `zh.ts`，`en.ts` 使用 `satisfies Strings`；`npm run build` 的 `tsc --noEmit` 保证两种语言键一致，未解析键会在编译期失败。
- **硬编码扫描**：用 TypeScript AST 扫描 `frontend/src/` 的 JSX 文本、属性字符串、字符串/模板字面量，排除注释与 `i18n/zh.ts`、`i18n/en.ts`、`lib/labels.ts`、`lib/dates.ts` 等集中文案/枚举/日期模块。扫描后仅剩有意保留的中文：品牌印章“碑”、“中文/EN”语言自称、中文目录汉字序号、公元前文案、中文分支标点。
- **枚举对照**：逐项对照 `backend/app/models.py` 的 CHECK 约束与 `frontend/src/lib/labels.ts`；见 §4。
- **逐页双语渲染**：用 jsdom + Testing Library 渲染四个栏目、各详情页与地图/编年状态，中英文各取合成样本；新增 `frontend/tests/i18n-completeness.test.tsx`（9 项）。既有 375 项继续通过。
- **未做**：真实浏览器、真实 PostgreSQL/语料、天地图 Key、WebGL/三维实机、读屏与键盘全站走查。

## 3. 逐页结果

| 范围 | 中文界面 | 英文界面 | 结论与证据 |
| --- | --- | --- | --- |
| 四栏目导航与设置 | 访碑/编年/书家/笔记、主题、语言 | Steles/Chronology/Calligraphers/Notes、Theme、language | 通过；`<html lang>` 同步；切换不刷新路由。`navigation.test.tsx`、`locale.test.tsx`、T66 用例 |
| 访碑 `/` | 地图降级、筛选、地点行、选中预览 | 地图降级、筛选、地点行、预览均英文；预览实物题名优先 `title_en`；计数单复数正确 | 通过（jsdom）；省/市选项与行政区名仍为中文数据，见 §6。`map-fallback.test.tsx`、T66 用例 |
| 作品检索 `/works` | 标题、碑/帖、朝代、检索、筛选回显、分页 | 同左；目录序号改用阿拉伯数字 | 通过；书体与原始纪年仍为中文数据。T66 用例 |
| 作品详情 `/works/:id` | 背景、导读、署名、考证、实物、来源、按语/待考 | 双语字段优先英文；缺译回退中文并显示缺译标签；考证类型已本地化；现藏地名优先英文 | 通过（jsdom）；`claim.value`、`locator`、来源书目与原始纪年为资料原文，见 §6。`work-detail.test.tsx`、T66 用例 |
| 实物详情 `/objects/:id` | 类型/存世/馆藏、流传、关联、考证、待考 | 类型/存世/馆藏、考证类型、馆藏注、待考、流传摘要均优先英文；图像替代文字按界面语言 | 通过（jsdom）；关联类型 `type` 仍为原始代码，见 §7。T66 用例 |
| 地点详情 `/places/:id` | 类型、省市、沿革旧称、坐标、馆藏实物、待考 | 类型、馆藏状态、待考优先英文；标签冒号切换为英文标点 | 通过（jsdom）；省市、旧称为中文数据，见 §6。T66 用例 |
| 编年二维 `/chronology` | 朝代名、年代、待考组、分页、空态 | 朝代名、年代、待考组、分页、空态英文 | 通过（jsdom）；原始纪年为中文资料原文。`catalogue-page.test.tsx` |
| 编年三维 | 进入/回退、WebGL 不可用、上下文丢失、低帧率、加载、空窗口 | 同一组文案均来自 `t`，英文文案已配对 | 静态与中文路径测试通过；真实 WebGL、字体与英文三维渲染未验证。`catalogue-3d.test.tsx`、`timeline-*` |
| 书家图录/详情 | 姓名、朝代、角色、确定度、生卒、简介 | 姓名/朝代/角色/生卒/简介优先英文；英文名缺失回退中文 | 通过；`aliases` 为中文数据，见 §6。`library-page.test.tsx`、`person-detail.test.tsx` |
| 笔记列表/详情 | 标题、日期、摘要、正文、缺译提示 | 标题/日期/正文优先英文；缺英文显示中文 + “English translation unavailable”；摘要按 T17 不跨语言回退 | 通过。`notes-page.test.tsx`、`note-detail.test.tsx` |
| 404 / 路由加载失败 / 加载 / 空态 / 错误重试 | 已本地化 | 已本地化 | 通过（jsdom）；后端非 404 的原始错误消息未本地化，见 §8。`routing.test.tsx`、`ui-state.test.tsx` |

## 4. 枚举与标签

| 枚举 | 取值 | 中文/英文 | 状态 |
| --- | --- | --- | --- |
| 地点类型 | institution / historical-site / district / city / region | 收藏机构/Institution 等 5 组 | 完整 |
| 存世状态 | surviving / lost / unknown | 存世/Surviving 等 3 组 | 完整 |
| 馆藏断言 | collection-institution / in-situ / last-known / unknown | 现藏/Held by 等 4 组 | 完整 |
| 署名角色 | 10 个 CHECK 值 | 撰书/Author-calligrapher 等 10 组 | 完整 |
| 确定度 | documented / approximate / disputed / unknown | 有据署名/Documented 等 | 完整；保留 certain/attributed 等旧值映射 |
| 书家身份 | documented / approximate / disputed / related / none | 有据署名/Documented 等 5 组 | 完整 |
| 实物类型 | 8 个 CHECK 值 | 原碑/Original stele 等 8 组 | 完整 |
| 考证陈述类型 | source-report / scholarly-opinion / editor-interpretation | 文献报道/Source report 等 3 组 | **本次补齐**；译文待人工复核 |
| 坐标核实状态 | institution / secondary / unknown | 机构核实/Institution-verified 等 | 完整 |
| 实物关系类型 | 无 CHECK、无词表（如 `rubbing-of`） | 无 | **未解决**；需先确定后端词表，前端暂显示原始代码 |

## 5. 本次修订

全部为前端文案与展示层改动，未改 OpenAPI、数据库或依赖：

1. 新增 [`frontend/src/lib/localized.ts`](../frontend/src/lib/localized.ts)：统一双语单段/列表回退规则，返回实际语言与缺译方向；当前语言字段缺失时回退另一语言并明确标注。
2. [`WorkDetailPage`](../frontend/src/pages/WorkDetailPage.tsx)：背景、编辑按语、待考优先当前语言并显示缺译标签；考证 `kind` 本地化；实物现藏地名优先英文；访问日期使用语言对应冒号。
3. [`ObjectDetailPage`](../frontend/src/pages/ObjectDetailPage.tsx)：馆藏注、待考、流传摘要优先当前语言并标注缺译；考证 `kind` 本地化；现藏地名优先英文；图像 `alt` 按界面语言；中文原文加 `lang="zh-Hans"`。
4. [`PlaceDetailPage`](../frontend/src/pages/PlaceDetailPage.tsx)：待考优先当前语言并标注缺译；坐标信息与元数据冒号本地化；旧称标注中文语言。
5. [`PlacePreview`](../frontend/src/features/map/PlacePreview.tsx)：预览实物题名英文界面优先 `title_en`；实物计数改用语言函数。
6. [`PlaceRow`](../frontend/src/features/map/PlaceRow.tsx)：实物计数改用语言函数。
7. [`WorksPage`](../frontend/src/pages/WorksPage.tsx)：英文界面目录序号改为阿拉伯数字，中文保留汉字序号。
8. [`i18n/zh.ts`](../frontend/src/i18n/zh.ts)、[`i18n/en.ts`](../frontend/src/i18n/en.ts)：新增 `labelSeparator`；`objectCountLabel` 改为计数函数；英文作品/笔记/书家总数与实物署名数补齐单复数。
9. [`lib/labels.ts`](../frontend/src/lib/labels.ts)：新增 `claimKindsZh/En`。
10. [`MediaFigure`](../frontend/src/components/MediaFigure.tsx)、[`PersonCard`](../frontend/src/components/PersonCard.tsx)、[`PersonDetailPage`](../frontend/src/pages/PersonDetailPage.tsx)、[`Shell`](../frontend/src/components/layout/Shell.tsx)：标签冒号改用 `t.labelSeparator`。
11. 新增 [`tests/i18n-completeness.test.tsx`](../frontend/tests/i18n-completeness.test.tsx)（9 项）：双语字段回退、缺译标签、英文单复数、英文目录序号、地图预览、设置控件与“切换语言不改变路径/ID/查询串”。
12. [`tests/work-detail.test.tsx`](../frontend/tests/work-detail.test.tsx)：背景与导读同时缺英文时预期两个缺译标签。

## 6. 单语数据行为（保留原文，不自动翻译）

| 字段 | 当前行为 | 说明 |
| --- | --- | --- |
| `work.title_zh` / `title_en` | 中文题名始终为主标题，英文题名作副行 | 中文专名保留；与 T13/T45 约定一致 |
| `person.title_zh` / `title_en`、`note.title_zh` / `title_en` | 书家/笔记按界面语言选主标题，另一语言作副行 | T60/T64/T65 既有策略 |
| `work.script` | 原样显示（如“隶书”） | 无英文列 |
| `work.dynasty_qualifier`、`composition_date.raw` | 原样显示；英文界面可同时看到结构化解释（如 `Approximate: 185`） | T15 raw 优先；见 §7 待决定 |
| `person.aliases` | 原样显示中文别号 | 无英文列 |
| `place.province` / `city` / `historical_name` | 原样显示中文地名 | 无英文列；`/api/regions` 也只返回中文字符串 |
| `object.dimensions_raw` / `dimensions_note` | 原样显示 | 自由文本，无英文列 |
| `provenance.short_label` / `place_wording` / `type` | 原样显示；`summary_en` 现优先于英文界面 | 标签/地点措辞无英文列 |
| `claim.value` / `voice` / `locator` | 原样显示；`kind` 已本地化 | 引文/语态/定位属资料原文 |
| `source.title` / `publisher` / `locator` | 原样显示 | 书目信息 |
| `media.credit` / `license` | 原样显示 | 权利元数据 |
| `objects[].title_zh/title_en`、`places[].name_zh/name_en` | 题名/地名优先当前语言 | 已有双语列 |

## 7. 待人工复核 / 待维护者决定

1. **英文界面文案未人工审定**：`en.ts` 全部文案与本次新增 `claimKindsEn` 均按字面翻译，T66 不把机器翻译标为人工审定。
2. **考证类型译文**：“文献报道 / 学术观点 / 编辑解读”依据 `backend/app/models.py` 的 claims 注释直译，建议内容维护者复核。
3. **详情页中文主标题策略**：作品/实物/地点详情始终以中文题名为主标题；书家/笔记按界面语言选主标题。是否统一为“知识实体中文优先、作者文章语言优先”，需产品决定。
4. **英文界面作品年代**：`composition_date.raw` 为中文时仍按 T15 raw 优先显示（如 `c. 东汉185年`）；是否像生卒一样在英文界面改用结构化年份，需确认是否调整 T15 契约。
5. **实物关系类型**：`ObjectRelationship.type` 无 CHECK/词表，英文与中文界面都显示原始代码（如 `rubbing-of`）；需要后端先给稳定词表，前端不应自行编造译名。
6. **`scope=all` 标题**：书家页在 `?scope=all` 时标题仍为“书家/Calligraphers”，总数却为“人物/people”；是否新增“人物/People”标题需确认。
7. **后端错误详情**：详情页 404 已统一本地化；列表接口的 4xx/5xx `detail` 仍可能以英文原文进入 `ErrorNotice`。是否统一后端错误文案或前端兜底，另行决定。
8. **未使用字典键**：`collectionLabel`、`dynastyCountLabel`、`mapSelectHint`、`navCatalogue`、`noDynastyWorks`、`objectTitle`、`peopleCountLabel`、`workTitle` 当前无调用；不影响界面，清理另列。
9. **地图区域无障碍名称**：地图容器 `aria-label` 当前使用“天地图/Tianditu”（归因名），不是区域名称；属 T68 无障碍范围，未在 T66 修改。

## 8. 未验证事项

1. **真实浏览器**：Chromium/Firefox/Safari 的视觉、字体回退、窄屏与语言切换首屏；本环境只有 jsdom。
2. **真实语料**：数据库中英文列的覆盖率、中文专名实际形态、`notes_en`/`review_note_en`/`collection_note_en`/`summary_en` 的真实填充情况。
3. **地图与三维实机**：天地图真实 SDK/Key、英文注记、三维 Canvas 字体、WebGL 降级与英文标签渲染。
4. **读屏与 `<html lang>` 实际朗读效果**：仅验证 DOM 属性与 jsdom 行为。
5. **后端错误文案**：未验证列表接口 4xx/5xx 在中文界面的展示语言。
6. **全站人工点击走查**：本次逐页检查基于合成数据与 jsdom，不等于真实浏览器全站验收。

## 9. 风险与回滚

| 风险 | 缓解 / 回滚 |
| --- | --- |
| 新增缺译标签造成视觉噪音 | 仅在该节当前语言缺失时出现；可移除标签渲染而保留 `localized.ts` 回退逻辑 |
| 双语回退仍可能在英文界面显示中文资料 | 回退内容带 `lang`，主要阅读段显示缺译标签；不自动翻译 |
| 英文单复数规则只覆盖现有计数文案 | 新增计数时复用 `count === 1` 规则；无接口影响 |
| `objectCountLabel` 由字符串改为函数 | 仅前端内部两处调用，已通过类型检查与全量测试 |
| 误改公共文案影响其他页面 | 改动集中在 i18n 字典与展示层；回滚本任务提交即可恢复上一版本 |

回滚方式：`git revert <本任务提交>`。本任务不涉及数据库迁移、API 契约或部署，回滚无数据风险。

## 10. 提交与 PR

- 基线：`565aca3c`（`dev/wsl`）。
- 本任务提交：见 `git log -1`（提交信息以 `T66` 开头），仅包含上述前端改动、T66 证据与任务索引勾选。
- **未创建 PR**：本环境无 `gh`，且未获授权推送；分支 `dev/wsl` 未由本任务推送、未合并、未部署。PR 由维护者按流程创建和审查。
