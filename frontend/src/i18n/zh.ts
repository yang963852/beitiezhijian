/** 中文界面文案（默认语言）。

Strings 接口定义所有界面文案的结构，zh.ts 和 en.ts 必须保持一致。
多数字段是字符串；带参数的文案（计数、页码、年份等）是函数类型。
*/

export interface Strings {
  brand: string;
  navMap: string;
  navWorks: string;
  navLabel: string;
  localeLabel: string;
  /** 标签与值之间的分隔符：中文用全角冒号，英文用 ":"。 */
  labelSeparator: string;
  themeLabel: string;
  themeLight: string;
  themeDark: string;
  settingsLabel: string;
  githubRepository: string;
  loading: string;
  empty: string;
  /** 错误提示的结论句；原始错误信息由 ErrorNotice 以次要样式追加。 */
  loadErrorTitle: string;
  routeLoadErrorTitle: string;
  routeLoadError: string;
  backHome: string;
  retry: string;
  backToWorks: string;
  originBackToPerson: string;
  originBackToPersonDynasty: (dynasty: string) => string;
  notFoundTitle: string;
  notFoundHint: string;

  placesTitle: string;
  visitObjectsTitle: string;
  noVisitObjects: string;
  visitRegionLabel: string;
  overseasCountriesLabel: string;
  visitObjectTypeLabel: string;
  visitObjectTypeAll: string;
  visitShowPlace: string;
  visitShowPlaceFor: (title: string) => string;
  mapLoading: string;
  mapMissingKey: string;
  mapMissingCoordinates: string;
  mapNoCoordinatesHint: string;
  mapMissingKeyHint: string;
  mapScriptError: string;
  mapTimeout: string;
  mapSdkError: string;
  mapAttribution: string;
  showVisitObjects: string;
  hideVisitObjects: string;
  kindLabel: string;
  provinceLabel: string;
  provinceAll: string;
  cityLabel: string;
  lifeDatesUnrecorded: string;
  objectCountLabel: (count: number) => string;
  noCoordinatesLabel: string;
  institutionVerifiedLabel: string;
  detailLabel: string;
  selectedPlaceLabel: string;
  closePreviewLabel: string;
  locateMe: string;
  locating: string;
  locateFailed: string;
  searchPlaces: string;
  findWorks: string;
  searchThisArea: string;
  clearAreaSearch: string;
  areaSearchActive: string;

  worksTitle: string;
  worksHint: string;
  dynastyAll: string;
  dynastyLabel: string;
  studyBei: string;
  studyTie: string;
  searchWorks: string;
  noWorks: string;
  pagePrevious: string;
  pageNext: string;
  pageStatus: (page: number, totalPages: number) => string;
  emptyPage: string;
  backToFirstPage: string;
  filtersActiveLabel: string;
  clearFilterFor: (label: string, value: string) => string;
  filterChip: (label: string, value: string) => string;

  workTitle: string;
  workDateLabel: string;
  backgroundLabel: string;
  guideLabel: string;
  guideMissingEn: string;
  guideMissingZh: string;
  scriptLabel: string;
  objectsLabel: string;
  survivingLabel: string;
  attributionLabel: string;
  claimsLabel: string;
  sourcesLabel: string;
  accessedAtLabel: string;
  belongsToWorkLabel: string;
  viewOnMap: string;
  relatedWorksLabel: string;
  historicalPlaceLabel: string;
  coordinateMetaLabel: string;
  placeObjectsHint: string;
  mediaNotApproved: string;
  mediaNotPublic: string;
  mediaLoadFailed: string;
  mediaCreditLabel: string;
  mediaLicenseLabel: string;
  mediaAcquiredLabel: string;
  noObjects: string;

  placeObjects: string;
  historicalNameLabel: string;
  collectionLabel: string;
  catalogLabel: string;
  typeLabel: string;
  unverifiedLabel: string;
  coordinateLabel: string;
  eventsLabel: string;
  dimensionsLabel: string;
  objectTitle: string;
  reviewNoteLabel: string;
  notesLabel: string;
  relationshipLabel: string;
  mediaLabel: string;

  navCatalogue: string;
  navChronology: string;
  navPersons: string;
  navNotes: string;

  catalogueTitle: string;
  catalogueHint: string;
  dynastyCountLabel: string;
  noDynastyWorks: string;
  chronologyYearFocus: (year: number, radius: number) => string;
  chronologyClearYear: string;
  chronologyPendingLabel: string;
  chronologyTotal: (total: number) => string;
  chronologySearch: string;
  chronologyIndex: string;
  chronologyFilterYear: (year: number) => string;
  chronologyPageCount: (count: number) => string;
  chronologyViewYear: (year: number) => string;
  chronologyViewApproximateYear: (year: number) => string;
  chronologyViewDynasty: string;
  chronologyYearNotOnPage: (year: number) => string;
  chronologyViewModeLabel: string;
  chronologyView2D: string;
  chronologyView3D: string;
  chronologyBackToList: string;
  chronology3DNoWindow: string;
  chronology3DOpenEnded: string;
  chronology3DLoading: string;
  chronology3DLabel: string;
  chronology3DError: (message: string) => string;
  chronology3DWebglUnavailable: string;
  chronology3DContextLost: string;
  chronology3DLowFps: string;
  chronology3DEarly: string;
  chronology3DLate: string;
  chronology3DCaption: string;
  chronology3DNoNumeric: string;
  chronology3DScope: (filtered: number, windowed: number) => string;
  chronology3DOffAxis: (count: number) => string;
  chronology3DEntryFrom: (radius: number) => string;
  chronologySeeAllResults: string;
  chronologySpaceLabel: string;
  chronologySpaceScroll: string;
  chronologySpaceCylinder: string;
  chronologyScrollLabel: string;
  chronologyScrollEmpty: string;
  chronologyZoom: string;
  chronologyDecade: string;
  chronologyHalfCentury: string;
  chronologyFullDynasty: string;
  chronologyTruncated: (count: number) => string;
  chronologyScrollViewLabel: string;
  chronologyScrollFront: string;
  chronologyScrollOblique: string;
  chronologyScrollHint: string;
  chronologyScrollCaption: string;
  chronologyScrollSpan: (years: number) => string;
  chronologyScrollApproximate: string;
  chronologyScrollOnAxis: string;
  chronologyScrollMaxLayers: (count: number) => string;

  notesTitle: string;
  notesHint: string;
  searchNotes: string;
  notesTotal: (total: number) => string;
  noNotes: string;
  noMatchingNotes: string;
  noteNoBody: string;
  noteMissingEn: string;
  noteMissingZh: string;
  personsTitle: string;
  personsHint: string;
  peopleCountLabel: string;
  searchPersons: string;
  personsTotal: (total: number) => string;
  personsTotalAll: (total: number) => string;
  dynastyNameUnavailable: string;
  personWorksPreviewLabel: string;
  personObjectCount: (count: number) => string;
  noPeople: string;

  personTitle: string;
  personRecordTitle: string;
  draftLabel: string;
  personDynastyLabel: string;
  personAliasLabel: string;
  personBioLabel: string;
  personLifeLabel: string;
  personRolesLabel: string;
  personPrimaryWorksLabel: string;
  personOtherWorksLabel: string;
  personWorksEmpty: string;
  personWorksLabel: string;
  personObjectsLabel: string;
  periodUnknownLabel: string;
}

export const zhStrings: Strings = {
  brand: "碑帖之间",
  navMap: "访碑",
  navWorks: "碑帖作品",
  navLabel: "主导航",
  localeLabel: "界面语言",
  labelSeparator: "：",
  themeLabel: "主题",
  themeLight: "浅色",
  themeDark: "深色",
  settingsLabel: "设置",
  githubRepository: "GitHub 项目仓库",
  loading: "加载中…",
  empty: "暂无内容。",
  loadErrorTitle: "数据加载失败：",
  routeLoadErrorTitle: "页面资源未能载入",
  routeLoadError: "页面资源未能载入，重新载入后再试。",
  backHome: "返回地图",
  backToWorks: "作品列表",
  originBackToPerson: "回到书家",
  originBackToPersonDynasty: (dynasty) => `回到书家 · ${dynasty}`,
  retry: "重新加载",
  notFoundTitle: "未找到该记录",
  notFoundHint: "它可能已被移除，或链接有误。",

  placesTitle: "收藏地点",
  visitObjectsTitle: "碑帖实物",
  noVisitObjects: "当前筛选下暂无收录的碑帖。",
  visitRegionLabel: "省份或国家",
  overseasCountriesLabel: "海外国家",
  visitObjectTypeLabel: "碑帖类型",
  visitObjectTypeAll: "全部类型",
  visitShowPlace: "查看藏地",
  visitShowPlaceFor: (title) => `查看${title}的藏地`,
  mapLoading: "地图加载中…",
  mapMissingKey: "未配置地图密钥",
  mapMissingCoordinates: "无坐标地点",
  mapNoCoordinatesHint: "当前结果暂无可在地图上显示的收藏地点。",
  mapMissingKeyHint: "未配置地图密钥，碑帖列表仍可浏览。",
  mapScriptError: "地图脚本加载失败。",
  mapTimeout: "地图服务响应超时。",
  mapSdkError: "地图暂时不可用。",
  mapAttribution: "天地图",
  showVisitObjects: "展开碑帖列表",
  hideVisitObjects: "收起碑帖列表",
  kindLabel: "地点类型",
  provinceLabel: "省份",
  provinceAll: "全部省份",
  cityLabel: "城市",
  lifeDatesUnrecorded: "生卒未单列，参见下方小传",
  objectCountLabel: (count) => `${count} 件实物`,
  noCoordinatesLabel: "无坐标",
  institutionVerifiedLabel: "机构核实",
  detailLabel: "详情",
  selectedPlaceLabel: "已选地点",
  closePreviewLabel: "关闭预览",
  locateMe: "看我附近",
  locating: "定位中…",
  locateFailed: "无法获取位置，请选择省份或国家；列表仍是全国藏品。",
  searchPlaces: "搜地点",
  findWorks: "找作品",
  searchThisArea: "搜索此区域",
  clearAreaSearch: "退出区域搜索",
  areaSearchActive: "当前显示区域搜索结果",

  worksTitle: "碑帖作品",
  worksHint: "按朝代与类别浏览现存碑帖。",
  dynastyAll: "全部朝代",
  dynastyLabel: "朝代",
  studyBei: "碑",
  studyTie: "帖",
  searchWorks: "搜索作品",
  noWorks: "没有符合条件的作品。",
  pagePrevious: "上一页",
  pageNext: "下一页",
  pageStatus: (page, totalPages) => `第 ${page} / ${totalPages} 页`,
  emptyPage: "这一页没有结果。",
  backToFirstPage: "回到第一页",
  filtersActiveLabel: "当前筛选",
  clearFilterFor: (label, value) => `清除${label}筛选：${value}`,
  filterChip: (label, value) => `${label}：${value}`,

  workTitle: "作品",
  workDateLabel: "创作年代",
  backgroundLabel: "作品背景",
  guideLabel: "导读",
  guideMissingEn: "暂无英文译本",
  guideMissingZh: "暂无中文文本",
  scriptLabel: "书体",
  objectsLabel: "传世实物",
  survivingLabel: "现存",
  attributionLabel: "撰书者",
  claimsLabel: "考证",
  sourcesLabel: "文献来源",
  accessedAtLabel: "访问日期",
  belongsToWorkLabel: "所属作品",
  viewOnMap: "在地图中查看",
  relatedWorksLabel: "查看该地点相关作品",
  historicalPlaceLabel: "历史流传地点",
  coordinateMetaLabel: "坐标元数据",
  placeObjectsHint: "仅列出与本地点关联的实物；每件实物的馆藏状态见行内标注。",
  mediaNotApproved: "图像尚未通过公开审核，暂不加载。",
  mediaNotPublic: "未提供公开授权依据，暂不加载图像。",
  mediaLoadFailed: "图像加载失败。",
  mediaCreditLabel: "署名",
  mediaLicenseLabel: "许可",
  mediaAcquiredLabel: "获取日期",
  noObjects: "暂无实物记录。",

  placeObjects: "馆藏实物",
  historicalNameLabel: "沿革旧称",
  collectionLabel: "现藏",
  catalogLabel: "登录号",
  typeLabel: "类别",
  unverifiedLabel: "二手来源",
  coordinateLabel: "坐标信息",
  eventsLabel: "流传",
  dimensionsLabel: "尺寸",
  objectTitle: "实物",
  reviewNoteLabel: "编辑按语",
  notesLabel: "待考",
  relationshipLabel: "关联实物",
  mediaLabel: "图像",

  navCatalogue: "编年",
  navChronology: "编年",
  navPersons: "书家",
  navNotes: "笔记",

  catalogueTitle: "编年",
  catalogueHint: "按时代浏览全部碑帖作品，从先秦到当代。",
  dynastyCountLabel: "件",
  noDynastyWorks: "该朝代暂无作品记录。",
  chronologyYearFocus: (year, radius) => `已定位到 ${year} 年，显示前后 ${radius} 年`,
  chronologyClearYear: "查看全部年代",
  chronologyPendingLabel: "年代待考 / 仅朝代",
  chronologyTotal: (total) => `共 ${total} 件`,
  chronologySearch: "搜索编年",
  chronologyIndex: "本页朝代",
  chronologyFilterYear: (year) => `年份：${year}`,
  chronologyPageCount: (count) => `本页 ${count} 件`,
  chronologyViewYear: (year) => `在编年中定位 ${year} 年`,
  chronologyViewApproximateYear: (year) => `在编年中查看约 ${year} 年`,
  chronologyViewDynasty: "在编年中查看该朝代",
  chronologyYearNotOnPage: (year) => `当前页未找到 ${year} 年的作品，可翻页或查看全部年代。`,
  chronologyViewModeLabel: "阅读方式",
  chronologyView2D: "二维列表",
  chronologyView3D: "展卷看年代",
  chronologyBackToList: "返回二维列表",
  chronology3DNoWindow: "当前列表没有可上轴的作品；可以先选一个时期，或继续看下面的列表。",
  chronology3DOpenEnded:
    "该朝代没有确定结束年，本页也没有可上轴的作品；可以先选一个时期，或继续看下面的列表。",
  chronology3DLoading: "正在展开年代…",
  chronology3DLabel: "三维编年圆柱：早年在底部，晚年在顶部",
  chronology3DError: (message) => `圆柱未能加载，已回到展卷：${message}`,
  chronology3DWebglUnavailable: "浏览器不支持 WebGL 2，圆柱不可用；展卷仍可阅读。",
  chronology3DContextLost: "圆柱画面中断，已回到展卷；可手动重试。",
  chronology3DLowFps: "圆柱画面帧率不足，已回到展卷；可手动重试。",
  chronology3DEarly: "早",
  chronology3DLate: "晚",
  chronology3DCaption: "早年在底部，晚年在顶部；拖动可旋转，也可随时切换到二维列表。",
  chronology3DNoNumeric: "该窗口没有可上轴的作品；年代待考作品见二维列表。",
  chronology3DScope: (filtered, windowed) =>
    `筛选结果 ${filtered} 件\u3000当前时间窗 ${windowed} 件`,
  chronology3DOffAxis: (count) => `其中 ${count} 件年代待考，未上轴`,
  chronology3DEntryFrom: (radius) => `从此处展开，前后各 ${radius} 年`,
  chronologySeeAllResults: "查看全部结果",
  chronologySpaceLabel: "对照空间",
  chronologySpaceScroll: "展卷",
  chronologySpaceCylinder: "圆柱",
  chronologyScrollLabel: "展卷对照：年尺固定在下，纸层可横向拖动转动，题名始终正对读者",
  chronologyScrollEmpty: "这一段暂无可对照的作品",
  chronologyZoom: "时间尺度",
  chronologyDecade: "十年",
  chronologyHalfCentury: "五十年",
  chronologyFullDynasty: "本朝",
  chronologyTruncated: (count) => `仅展示前 ${count} 件，可缩小时间范围或查看全部结果。`,
  chronologyScrollViewLabel: "展卷视角",
  chronologyScrollFront: "正面看",
  chronologyScrollOblique: "侧面看",
  chronologyScrollHint: "横拖转动；点题名预览，再点一次进详情。",
  chronologyScrollCaption: "同代对照\u3000/\u3000一层一件作品",
  chronologyScrollSpan: (years) => `前后相距 ${years} 年`,
  chronologyScrollApproximate: "约",
  chronologyScrollOnAxis: "上轴",
  chronologyScrollMaxLayers: (count) =>
    `展卷最多摊开 ${count} 层，其余留在本目录；点目录即上轴对照。`,

  notesTitle: "笔记",
  notesHint: "按发布时间阅读作者文章。",
  searchNotes: "搜索笔记",
  notesTotal: (total) => `共 ${total} 篇`,
  noNotes: "暂无公开笔记。",
  noMatchingNotes: "没有符合条件的笔记。",
  noteNoBody: "暂无正文。",
  noteMissingEn: "暂无英文译文",
  noteMissingZh: "暂无中文正文",
  personsTitle: "书家",
  personsHint: "按时代编次浏览历代书家，从其作品进入碑帖。",
  peopleCountLabel: "位书家",
  searchPersons: "搜索书家",
  personsTotal: (total) => `共 ${total} 位书家`,
  personsTotalAll: (total) => `共 ${total} 位人物`,
  dynastyNameUnavailable: "朝代名称暂不可用",
  personWorksPreviewLabel: "署名作品",
  personObjectCount: (count) => `另有 ${count} 件实物署名`,
  noPeople: "没有符合条件的书家。",

  personTitle: "书家",
  personRecordTitle: "人物",
  draftLabel: "草稿",
  personDynastyLabel: "所属时代",
  personAliasLabel: "别号",
  personBioLabel: "简介",
  personLifeLabel: "生卒",
  personRolesLabel: "署名角色",
  personPrimaryWorksLabel: "主要署名作品",
  personOtherWorksLabel: "其他关联",
  personWorksEmpty: "暂无作品记录。",
  personWorksLabel: "署名的作品",
  personObjectsLabel: "署名的实物",
  periodUnknownLabel: "时代待考",
};
