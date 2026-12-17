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

编年和书家的交互图共用[纸面与题头](../frontend/src/styles/index.css)的 `.atlas-sheet` 和 `.atlas-heading`。宋体标题配楷体题注，青墨连线，朱色提示选中，淡金刻度只作衬底。[江岸](../frontend/src/assets/ink-river.webp)和[墨星](../frontend/src/assets/ink-star.webp)是为界面生成的装饰图，均随站点分发。调整图谱时要分清两类标记。

- [朝代树](../frontend/src/features/chronology/scene.ts)的花叶仅示意疏密，件数以题签为准，逐件纪年见[枝干近景](../frontend/src/features/chronology/BranchReader.tsx)。
- [星图](../frontend/src/features/stars/StarAtlas.tsx)用数字标示每朝的书家人数。只有关系数据生成的连线表示人物关联，星点间距和亮度没有史料含义。

## 改完如何核对

- 路由或筛选改动要测试直接打开、刷新、后退、非法参数和缺失记录。参考[深链接](../frontend/tests/deep-links.test.tsx)与[参数测试](../frontend/tests/url-params.test.ts)。
- 改 UI 时同步[双语文案](../frontend/src/i18n)，复用[样式](../frontend/src/styles/index.css)和[公共组件](../frontend/src/components)。检查 390px 窄屏、深浅主题和键盘焦点。
- 地图无密钥、定位被拒绝、WebGL 2 不可用或持续低帧率时，仍要能读列表。模拟测试不能替代真实瓦片、移动设备和 GPU 验收。
- 写数据前先核对原始文献与使用许可。合成夹具只证明代码行为，无法验证真实语料质量、查询性能或生产恢复能力。

## 历史资料

源码旧注释中的 T09–T19 对应[原设计稿、工程原则和课程对照](https://github.com/yang963852/beitiezhijian/tree/e0c58e1381bdcd1f65923360c48c56f0c01ece20/docs)。[最初的前端方案](https://github.com/yang963852/beitiezhijian/blob/e0c58e1381bdcd1f65923360c48c56f0c01ece20/%E5%89%8D%E7%AB%AF%E5%B7%A5%E7%A8%8B%E6%96%B9%E6%A1%88.md)保留在同一版。查历史取舍时可回看这些文件，当前行为以代码、测试和接口快照为准。
