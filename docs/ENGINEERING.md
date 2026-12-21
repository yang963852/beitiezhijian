# 从页面找到实现

[本地运行](../README.md) · [协作约定](../AGENTS.md) · [内容写作](CONTENT-RENDERING.md) · [部署](DEPLOY.md)

## 一次请求经过哪里

以 `/works?dynasty=tang&page=2` 为例。

1. [路由表](../frontend/src/router.tsx) 加载 [WorksPage](../frontend/src/pages/WorksPage.tsx)。[参数规则](../frontend/src/lib/url-params.ts) 校验已知字段，保留未知参数。换筛选条件回到第一页，清理旧链接时保留锚点。
2. [查询 hooks](../frontend/src/api/queries.ts) 把筛选条件放入缓存键。[HTTP 客户端](../frontend/src/api/client.ts) 调用 `/api/works`。作品和人物的旧调用省略 `page` 时返回数组，分页调用返回 `items / total / page / limit`。笔记始终分页。
3. [FastAPI 路由](../backend/app/main.py) 负责筛选、排序与聚合，[数据模型](../backend/app/models.py) 对应 PostgreSQL，[响应模型](../backend/app/schemas.py) 决定公开字段。接口细节查 [OpenAPI 快照](../frontend/openapi.json)，修改后按 [README](../README.md) 重新生成。
4. [作品页](../frontend/src/pages/WorkDetailPage.tsx) 展示作品的纪年与署名。一件作品可以对应多件[实物](../frontend/src/pages/ObjectDetailPage.tsx)，实物各有流传记录和收藏地点。现存实物数量不能直接推断原石是否存世。

## 各页容易改错的地方

| 入口 | 行为约定 | 从哪里查 |
| --- | --- | --- |
| 访碑 `/` | `country` 先查海外地点再按国家筛选。`place` 只选中地点，`bounds` 按西、南、东、北展开。旧 `city/kind/q` 已停用。用户主动操作才请求定位。 | [地图页](../frontend/src/pages/MapPage.tsx) · [地图适配](../frontend/src/features/map) |
| 作品检索 `/works` | `date_kind` 按服务端纪年类型筛选，支持确年、约年、区间、仅知朝代和待考。它与归属朝代 `dynasty` 独立，可以叠加。题名搜索覆盖中英文，结果行优先显示原始纪年。 | [检索页](../frontend/src/pages/WorksPage.tsx) · [纪年显示](../frontend/src/lib/dates.ts) |
| 编年 `/chronology` | 优先定位 `#work-作品ID`，再按 `year` 查前后各 25 年，跨公元分界时跳过零年。公元前、区间和待考作品可按朝代定位。列表沿用服务端顺序，保留原纪年。 | [年代推导](../backend/app/chronology.py) · [定位](../frontend/src/lib/chronology.ts) · [列表和树](../frontend/src/pages/CataloguePage.tsx) |
| 书家 `/persons` | 默认书家，`scope=all` 包含其他人物。`view=stars` 可跨朝代跳转。只展示有关系级引文且两端在图录内的关系，区分草稿和已校对记录。 | [人物页](../frontend/src/pages/LibraryPage.tsx) · [星图](../frontend/src/features/stars) |
| 笔记 `/notes` | 列表、详情和统计采用同一公开条件。私有、草稿、未到发布日期的笔记详情返回 404。 | [公开条件](../backend/app/main.py) · [正文规则](CONTENT-RENDERING.md) |

`/catalogue`、`/library` 和旧单数详情路径使用 [replace 跳转](../frontend/src/components/LegacyRedirect.tsx)，保留查询串、锚点和路由状态。从书家或作品检索进入详情的返回入口依赖[路由状态](../frontend/src/lib/origin.ts)，分享网址时不会虚构来路。从作品或实物点「返回检索结果」会恢复列表的筛选和页码，原作品仍在该页时将焦点移回该行。

## 题签、印记与图谱

[报头](../frontend/src/components/layout/Shell.tsx)和浏览器标签共用[「碑帖之間」印稿](../frontend/public/favicon.svg)。右列「碑帖」、左列「之間」，取[国博藏秦始皇、秦二世双诏版](https://www.chnmuseum.cn/zp/zpml/csp/202008/t20200826_247416.shtml)的刻线意趣，以细朱文重新设计。印稿是现代标志。路径保留边栏缺口，小尺寸略加粗，放大时才叠印泥纹理。相邻站名已提供读屏名称，图像留空 `alt`。

[全局样式](../frontend/src/styles/index.css)中，`.glass` 用于浮动控件，在浏览器不支持背景模糊或用户要求降低透明度时回退到实色。`.paper-card` 为成组内容提供圆角与投影。[松下访碑](../frontend/src/assets/stele-visit.webp)仅在缺少地图密钥时出现，[江景](../frontend/src/assets/spring-river.webp)用于图录题头。两幅画均为 AI 生成的界面装饰，不对应具体史迹或馆藏。

夜间主题有三幅独立的配画，分别用于[访碑](../frontend/src/assets/stele-visit-night.webp)、[图录题头](../frontend/src/assets/spring-river-night.webp)和[图谱下缘](../frontend/src/assets/ink-river-night.webp)。它们由对应的日景图生成。调整裁切时应同时检查两套图，尤其在窄屏上给月亮、提灯人和标题留足空间。朝代树根据根元素的 `color-scheme` 调整材质和光照，切换主题不改变枝梢位置。

编年和书家的交互图共用纸面与题头 `.atlas-sheet` 和 `.atlas-heading`。宋体标题配楷体题注，青墨连线，朱色提示选中，淡金刻度只作衬底。[江岸](../frontend/src/assets/ink-river.webp)和[墨星](../frontend/src/assets/ink-star.webp)是为界面生成的装饰图，均随站点分发。调整图谱时要分清两类标记。

- [朝代树](../frontend/src/features/chronology/scene.ts)的花叶仅示意疏密，件数以题签为准，逐件纪年见[枝干近景](../frontend/src/features/chronology/BranchReader.tsx)。
- [星图](../frontend/src/features/stars/StarAtlas.tsx)用数字标示每朝的书家人数。只有关系数据生成的连线表示人物关联，星点间距和亮度没有史料含义。

## 中英文分版

中文是默认语言，地址不带前缀（`/`、`/works`、`/chronology` 等），旧中文链接保持不变。英文是独立版本，统一加 `/en` 前缀（`/en`、`/en/works`、`/en/chronology` 等），旧路径在英文下同样保留（`/en/catalogue` → `/en/chronology`）。

- [语言路径工具](../frontend/src/lib/paths.ts) 从 URL 判断语言并生成带前缀的站内地址；[根布局](../frontend/src/components/RootLayout.tsx) 把语言交给 `LocaleProvider`，切换语言时跳到对应前缀并保留路径、查询串与锚点。
- 站内链接统一走 [LocalLink](../frontend/src/components/LocalLink.tsx)，禁止直接写死无前缀的英文链接；旧路径重定向与作品检索的来路同样按当前语言加前缀。
- 页面内容严格按语言分离：中文页只显示中文（保留原始纪年与中文专名），英文页只显示英文。[内容选择规则](../frontend/src/lib/localized.ts) 在英文缺译时只显示缺译标记，不回退中文正文；[拼音回退](../frontend/src/lib/pinyin.ts) 用实体 ID 的拼音 slug（如 `cao-quan-bei` → Cao Quan Bei）与常用字表替代中文专名。
- 单语字段（书体、朝代修饰、事件类型、省市、卷页、书名等）在 [标签字典](../frontend/src/lib/labels.ts) 中按语言转换，未收录的中文按拼音回退。
- 后端接口仍同时返回 `_zh` / `_en` 字段以兼容既有客户端；按语言挑选与投影集中在前端内容层，页面组件不再各自判断。

## 改完如何核对

- 路由或筛选改动要测试直接打开、刷新、后退、非法参数和缺失记录。参考[深链接](../frontend/tests/deep-links.test.tsx)与[参数测试](../frontend/tests/url-params.test.ts)。
- 改 UI 时同步[双语文案](../frontend/src/i18n)，复用[样式](../frontend/src/styles/index.css)和[公共组件](../frontend/src/components)。检查 390px 窄屏、深浅主题和键盘焦点。
- 地图无密钥、定位被拒绝、WebGL 2 不可用或持续低帧率时，仍要能读列表。模拟测试不能替代真实瓦片、移动设备和 GPU 验收。
- 写数据前先核对原始文献与使用许可。合成夹具只证明代码行为，无法验证真实语料质量、查询性能或生产恢复能力。

## 历史资料

源码旧注释中的 T09–T19 对应[原设计稿、工程原则和课程对照](https://github.com/yang963852/beitiezhijian/tree/e0c58e1381bdcd1f65923360c48c56f0c01ece20/docs)。[最初的前端方案](https://github.com/yang963852/beitiezhijian/blob/e0c58e1381bdcd1f65923360c48c56f0c01ece20/%E5%89%8D%E7%AB%AF%E5%B7%A5%E7%A8%8B%E6%96%B9%E6%A1%88.md)保留在同一版。查历史取舍时可回看这些文件，当前行为以代码、测试和接口快照为准。
