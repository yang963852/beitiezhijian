/**
 * 后端枚举值 → 界面文案映射。
 *
 * API 有意返回原始值（bei/tie, surviving/unknown 等），
 * 在此处一次性映射为人类可读文案，而非在标记中散布原始代码。
 * 添加后端枚举值只需在此文件中添加对应条目。
 */

import { hasCjk, toPinyin } from "./pinyin";

// 省区代码保留在 API、URL 和本地偏好中，仅翻译显示文字。旧库也可能直接给出中文。
const regions = new Map<string, [string, string]>([
  ["beijing", ["北京", "Beijing"]],
  ["gansu", ["甘肃", "Gansu"]],
  ["hebei", ["河北", "Hebei"]],
  ["henan", ["河南", "Henan"]],
  ["hong-kong", ["香港", "Hong Kong"]],
  ["hubei", ["湖北", "Hubei"]],
  ["hunan", ["湖南", "Hunan"]],
  ["jiangsu", ["江苏", "Jiangsu"]],
  ["jilin", ["吉林", "Jilin"]],
  ["liaoning", ["辽宁", "Liaoning"]],
  ["overseas", ["海外", "Overseas"]],
  ["shaanxi", ["陕西", "Shaanxi"]],
  ["shandong", ["山东", "Shandong"]],
  ["shanghai", ["上海", "Shanghai"]],
  ["shanxi", ["山西", "Shanxi"]],
  ["taiwan", ["台湾", "Taiwan"]],
  ["tianjin", ["天津", "Tianjin"]],
  ["yunnan", ["云南", "Yunnan"]],
]);

// 旧库或真实语料可能直接存中文省名；英文界面同样转成通行英文名。
const provinceNamesZhToEn: Record<string, string> = {
  北京: "Beijing",
  天津: "Tianjin",
  上海: "Shanghai",
  重庆: "Chongqing",
  河北: "Hebei",
  河南: "Henan",
  山东: "Shandong",
  山西: "Shanxi",
  陕西: "Shaanxi",
  江苏: "Jiangsu",
  浙江: "Zhejiang",
  安徽: "Anhui",
  福建: "Fujian",
  江西: "Jiangxi",
  湖北: "Hubei",
  湖南: "Hunan",
  广东: "Guangdong",
  广西: "Guangxi",
  海南: "Hainan",
  四川: "Sichuan",
  贵州: "Guizhou",
  云南: "Yunnan",
  西藏: "Tibet",
  甘肃: "Gansu",
  青海: "Qinghai",
  宁夏: "Ningxia",
  新疆: "Xinjiang",
  内蒙古: "Inner Mongolia",
  辽宁: "Liaoning",
  吉林: "Jilin",
  黑龙江: "Heilongjiang",
  香港: "Hong Kong",
  澳门: "Macao",
  台湾: "Taiwan",
  海外: "Overseas",
};

export function provinceLabel(code: string | null | undefined, locale: "zh" | "en") {
  if (!code) return "";
  const byCode = regions.get(code);
  if (byCode) return byCode[locale === "zh" ? 0 : 1];
  if (locale === "en") return provinceNamesZhToEn[code] ?? (hasCjk(code) ? toPinyin(code) : code);
  return code;
}

// 常见城市中文名 → 英文；未收录时按拼音回退。
const cityNamesZhToEn: Record<string, string> = {
  北京: "Beijing",
  上海: "Shanghai",
  天津: "Tianjin",
  重庆: "Chongqing",
  西安: "Xi'an",
  洛阳: "Luoyang",
  开封: "Kaifeng",
  南京: "Nanjing",
  杭州: "Hangzhou",
  苏州: "Suzhou",
  成都: "Chengdu",
  广州: "Guangzhou",
  泉州: "Quanzhou",
  曲阜: "Qufu",
  泰安: "Tai'an",
  敦煌: "Dunhuang",
  天水: "Tianshui",
  汉中: "Hanzhong",
  太原: "Taiyuan",
  大同: "Datong",
  郑州: "Zhengzhou",
  武汉: "Wuhan",
  长沙: "Changsha",
  济南: "Jinan",
  青岛: "Qingdao",
  沈阳: "Shenyang",
  台北: "Taipei",
  香港: "Hong Kong",
  澳门: "Macao",
  桂林: "Guilin",
  扬州: "Yangzhou",
  绍兴: "Shaoxing",
  宁波: "Ningbo",
  温州: "Wenzhou",
  福州: "Fuzhou",
  厦门: "Xiamen",
  昆明: "Kunming",
  兰州: "Lanzhou",
  银川: "Yinchuan",
  拉萨: "Lhasa",
  长春: "Changchun",
  哈尔滨: "Harbin",
  石家庄: "Shijiazhuang",
  合肥: "Hefei",
  南昌: "Nanchang",
  贵阳: "Guiyang",
  南宁: "Nanning",
  海口: "Haikou",
  深圳: "Shenzhen",
  珠海: "Zhuhai",
};

export function cityLabel(city: string | null | undefined, locale: "zh" | "en"): string {
  if (!city) return "";
  if (locale === "zh") return city;
  return cityNamesZhToEn[city] ?? (hasCjk(city) ? toPinyin(city) : city);
}

// 地点类型 → 中文标签
export const placeKindsZh: Record<string, string> = {
  institution: "收藏机构",
  "historical-site": "历史遗址",
  district: "地区",
  city: "城市",
  region: "区域",
};

// 地点类型 → 英文标签
export const placeKindsEn: Record<string, string> = {
  institution: "Institution",
  "historical-site": "Historical site",
  district: "District",
  city: "City",
  region: "Region",
};

// 存世状态 → 中文标签
export const survivalZh: Record<string, string> = {
  surviving: "存世",
  lost: "佚失",
  unknown: "存亡未详",
};

// 存世状态 → 英文标签
export const survivalEn: Record<string, string> = {
  surviving: "Surviving",
  lost: "Lost",
  unknown: "Uncertain",
};

// 馆藏断言类型 → 中文标签（与 objects.collection_kind CHECK 约束一致）。
// 只有 collection-institution 可以使用「现藏」；last-known 是最后著录地点。
export const collectionKindsZh: Record<string, string> = {
  "collection-institution": "现藏",
  "in-situ": "原址保存",
  "last-known": "最后著录地点",
  unknown: "馆藏待考",
};

// 馆藏断言类型 → 英文标签
export const collectionKindsEn: Record<string, string> = {
  "collection-institution": "Held by",
  "in-situ": "In situ",
  "last-known": "Last known location",
  unknown: "Collection uncertain",
};

// 署名角色 → 中文标签（与 attributions.role CHECK 约束一致）
export const attributionRolesZh: Record<string, string> = {
  "author-and-calligrapher": "撰书",
  author: "撰文",
  calligrapher: "书写",
  copyist: "摹写",
  "colophon-author": "题跋",
  engraver: "刻工",
  "title-writer": "题额",
  compiler: "编纂",
  sponsor: "出资",
  unknown: "未详",
};

// 署名角色 → 英文标签
export const attributionRolesEn: Record<string, string> = {
  "author-and-calligrapher": "Author-calligrapher",
  author: "Author",
  calligrapher: "Calligrapher",
  copyist: "Copyist",
  "colophon-author": "Colophon author",
  engraver: "Engraver",
  "title-writer": "Title writer",
  compiler: "Compiler",
  sponsor: "Sponsor",
  unknown: "Unknown",
};

// 书家身份五档 → 中文标签（T16 §2.3）。
// documented/approximate/disputed 只表示存在相应确定度的显式书写者署名，
// 不表示人物一定是代表作书家或艺术水平最高者。
export const calligrapherStatesZh: Record<string, string> = {
  documented: "有据署名",
  approximate: "大致署名",
  disputed: "争议署名",
  related: "其他关联",
  none: "未见署名",
};

// 书家身份五档 → 英文标签
export const calligrapherStatesEn: Record<string, string> = {
  documented: "Documented",
  approximate: "Approximate",
  disputed: "Disputed",
  related: "Related",
  none: "No attribution",
};

// 署名/考证确定度 → 中文标签。
// 数据库 CHECK 使用 documented/approximate/disputed/unknown；T16 §6.2 已确认
// 四值文案，并明确 disputed/unknown 可以链接人物页，但必须带确定度标签。
// T13 文本提到的 certain/attributed/uncertain 一并保留，避免旧数据回退为原始代码。
export const certaintyZh: Record<string, string> = {
  documented: "有据署名",
  certain: "确证",
  approximate: "大致署名",
  attributed: "传说署名",
  disputed: "争议署名",
  uncertain: "存疑",
  unknown: "署名待考",
};

// 署名/考证确定度 → 英文标签
export const certaintyEn: Record<string, string> = {
  documented: "Documented",
  certain: "Certain",
  approximate: "Approximate",
  attributed: "Attributed",
  disputed: "Disputed",
  uncertain: "Uncertain",
  unknown: "Unknown",
};

// 考证陈述类型 → 中文标签（与 claims.kind CHECK 约束一致）。
// 取值含义见 backend/app/models.py 的 claims 注释：文献报道 / 学术观点 / 编辑解读。
export const claimKindsZh: Record<string, string> = {
  "source-report": "文献报道",
  "scholarly-opinion": "学术观点",
  "editor-interpretation": "编辑解读",
};

// 考证陈述类型 → 英文标签
export const claimKindsEn: Record<string, string> = {
  "source-report": "Source report",
  "scholarly-opinion": "Scholarly opinion",
  "editor-interpretation": "Editorial interpretation",
};

// 实物类型 → 中文标签
export const objectTypesZh = {
  "original-stele": "原碑",
  "ink-manuscript": "墨迹稿本",
  "manuscript-copy": "稿本",
  rubbing: "拓本",
  recarving: "重刻",
  "bronze-vessel": "铜器",
  "cliff-inscription": "摩崖石刻",
  fragment: "残石",
};
export type ObjectType = keyof typeof objectTypesZh;

// 实物类型 → 英文标签
export const objectTypesEn: Record<ObjectType, string> = {
  "original-stele": "Original stele",
  "ink-manuscript": "Ink manuscript",
  "manuscript-copy": "Manuscript copy",
  rubbing: "Rubbing",
  recarving: "Recarving",
  "bronze-vessel": "Bronze vessel",
  "cliff-inscription": "Cliff inscription",
  fragment: "Fragment",
};

/** 从映射字典中查找值对应的标签；无值时返回 fallback 或 "—" */
export function labelOf(
  dict: Record<string, string>,
  value: string | null | undefined,
  fallback?: string
): string {
  if (!value) return fallback ?? "—";
  return dict[value] ?? value; // 未找到映射时返回原始值
}

// ================================================================ 单语字段的英文回退
// 书体、朝代修饰、事件类型、书名等字段在数据库中只有中文。
// 英文界面优先查字典；查不到时用拼音替代，避免英文页混入中文。

/** 书体 → 英文（保留拼音名，便于对照中文原词）。 */
export const scriptNamesEn: Record<string, string> = {
  篆书: "Seal script (Zhuanshu)",
  小篆: "Small seal script (Xiaozhuan)",
  大篆: "Large seal script (Dazhuan)",
  隶书: "Clerical script (Lishu)",
  楷书: "Regular script (Kaishu)",
  行书: "Running script (Xingshu)",
  草书: "Cursive script (Caoshu)",
  魏碑: "Wei stele script (Weibei)",
  甲骨文: "Oracle bone script (Jiaguwen)",
  金文: "Bronze script (Jinwen)",
  章草: "Zhangcao",
  今草: "Jincao",
  狂草: "Kuangcao",
  行楷: "Xingkai",
  行草: "Xingcao",
  八分: "Bafen",
  小楷: "Small regular script (Xiaokai)",
  榜书: "Bangshu",
  篆隶: "Seal and clerical scripts",
  隶楷: "Clerical and regular scripts",
  楷行: "Regular and running scripts",
  鸟虫篆: "Bird-worm seal script (Niaochongzhuan)",
  瘦金体: "Slender gold script (Shoujinti)",
};

export function scriptLabel(script: string | null | undefined, locale: "zh" | "en"): string {
  if (!script) return "";
  const trimmed = script.trim();
  if (locale === "zh") return trimmed;
  return scriptNamesEn[trimmed] ?? (hasCjk(trimmed) ? toPinyin(trimmed) : trimmed);
}

/** 朝代/政权中文名 → 英文（用于纪年 era 与朝代修饰语）。 */
export const dynastyNamesEn: Record<string, string> = {
  先秦: "Pre-Qin",
  夏: "Xia",
  商: "Shang",
  周: "Zhou",
  春秋: "Spring and Autumn",
  战国: "Warring States",
  秦: "Qin",
  西汉: "Western Han",
  东汉: "Eastern Han",
  汉: "Han",
  三国: "Three Kingdoms",
  曹魏: "Cao Wei",
  蜀汉: "Shu Han",
  东吴: "Eastern Wu",
  西晋: "Western Jin",
  东晋: "Eastern Jin",
  晋: "Jin",
  十六国: "Sixteen Kingdoms",
  南朝: "Southern Dynasties",
  北朝: "Northern Dynasties",
  南北朝: "Northern and Southern Dynasties",
  北魏: "Northern Wei",
  东魏: "Eastern Wei",
  西魏: "Western Wei",
  北齐: "Northern Qi",
  北周: "Northern Zhou",
  隋: "Sui",
  唐: "Tang",
  五代: "Five Dynasties",
  五代十国: "Five Dynasties and Ten Kingdoms",
  北宋: "Northern Song",
  南宋: "Southern Song",
  宋: "Song",
  辽: "Liao",
  金: "Jin",
  西夏: "Western Xia",
  元: "Yuan",
  明: "Ming",
  清: "Qing",
  民国: "Republic of China",
  现代: "Modern",
  当代: "Contemporary",
  新中国: "People's Republic of China",
};

/** 纪年中的朝代名：中文原样，英文查表，缺项按拼音回退。 */
export function eraLabel(era: string | null | undefined, locale: "zh" | "en"): string {
  if (!era) return "";
  const trimmed = era.trim();
  if (locale === "zh") return trimmed;
  return dynastyNamesEn[trimmed] ?? (hasCjk(trimmed) ? toPinyin(trimmed) : trimmed);
}

const QUALIFIER_PERIODS: Record<string, string> = {
  早期: "Early",
  初期: "Early",
  前期: "Early",
  初: "Early",
  中期: "Middle",
  中叶: "Middle",
  晚期: "Late",
  末期: "Late",
  后期: "Late",
  末: "Late",
};

/**
 * 朝代修饰语（如「东汉晚期」）：中文原样；英文拆成 Early/Middle/Late + 朝代英文名，
 * 无法识别且含中文时回退到朝代英文名，保证英文页不出现中文。
 */
export function dynastyQualifierLabel(
  qualifier: string | null | undefined,
  dynastyEn: string | null | undefined,
  locale: "zh" | "en"
): string | null {
  if (!qualifier) return dynastyEn ?? null;
  const trimmed = qualifier.trim();
  if (locale === "zh") return trimmed;
  if (dynastyNamesEn[trimmed]) return dynastyNamesEn[trimmed];
  const match = /^(.+?)(早期|中期|晚期|初期|末期|中叶|前期|后期|初|末)$/.exec(trimmed);
  if (match && dynastyNamesEn[match[1]]) {
    return `${QUALIFIER_PERIODS[match[2]]} ${dynastyNamesEn[match[1]]}`;
  }
  if (!hasCjk(trimmed)) return trimmed;
  return dynastyEn ?? toPinyin(trimmed);
}

/** 流传事件类型 → 英文；未收录的中文按拼音回退。 */
export const eventTypesEn: Record<string, string> = {
  出土: "Unearthed",
  出土于: "Unearthed at",
  发现: "Discovered",
  发现于: "Discovered at",
  入藏: "Accessioned",
  征集: "Acquired",
  购买: "Purchased",
  购藏: "Purchased",
  捐赠: "Donated",
  拨交: "Transferred",
  迁移: "Moved",
  拆移: "Relocated",
  著录: "Recorded",
  损毁: "Damaged",
  毁: "Destroyed",
  佚失: "Lost",
  存世: "Surviving",
  现存: "Extant",
  原址保存: "Preserved in situ",
  重刻: "Recarved",
  翻刻: "Recut",
  拓制: "Rubbed",
  发掘: "Excavated",
  盗掘: "Looted",
  修缮: "Restored",
  补刻: "Repaired and recarved",
  埋藏: "Buried",
  下落不明: "Whereabouts unknown",
  藏于: "Held at",
};

export function eventTypeLabel(type: string | null | undefined, locale: "zh" | "en"): string {
  if (!type) return "";
  const trimmed = type.trim();
  if (locale === "zh") return trimmed;
  return eventTypesEn[trimmed] ?? (hasCjk(trimmed) ? toPinyin(trimmed) : trimmed);
}

/** 实物关系类型（后端代码值）→ 双语标签。 */
export const relationshipTypesZh: Record<string, string> = {
  "rubbing-of": "拓本",
  "recarving-of": "重刻",
  "fragment-of": "残石",
  "copy-of": "摹本",
  "ink-manuscript-of": "墨迹稿本",
  "original-of": "原碑",
  "related-to": "相关",
};

export const relationshipTypesEn: Record<string, string> = {
  "rubbing-of": "Rubbing of",
  "recarving-of": "Recarving of",
  "fragment-of": "Fragment of",
  "copy-of": "Copy of",
  "ink-manuscript-of": "Ink manuscript of",
  "original-of": "Original of",
  "related-to": "Related to",
};

export function relationshipLabel(type: string | null | undefined, locale: "zh" | "en"): string {
  if (!type) return "—";
  const dict = locale === "zh" ? relationshipTypesZh : relationshipTypesEn;
  return dict[type] ?? (locale === "en" ? type.replace(/-/g, " ") : type);
}

const CHINESE_NUMERALS: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

function numeralToArabic(value: string): string {
  if (/^\d+$/.test(value)) return value;
  if (value === "十") return "10";
  const [tens, ones] = value.split("十");
  if (ones !== undefined) {
    const tensValue = tens ? (CHINESE_NUMERALS[tens] ?? 1) : 1;
    const onesValue = ones ? (CHINESE_NUMERALS[ones] ?? 0) : 0;
    return String(tensValue * 10 + onesValue);
  }
  return String(CHINESE_NUMERALS[value] ?? value);
}

/** 文献定位（卷/页/期/册）：英文转成 Vol./p./Issue；其余中文按拼音回退。 */
export function locatorLabel(locator: string | null | undefined, locale: "zh" | "en"): string {
  if (!locator) return "";
  const trimmed = locator.trim();
  if (locale === "zh" || !hasCjk(trimmed)) return trimmed;
  const patterns: Array<[RegExp, (n: string) => string]> = [
    [/^卷([一二三四五六七八九十\d]+)$/, (n) => `Vol. ${n}`],
    [/^第([一二三四五六七八九十\d]+)卷$/, (n) => `Vol. ${n}`],
    [/^第([一二三四五六七八九十\d]+)册$/, (n) => `Vol. ${n}`],
    [/^第([一二三四五六七八九十\d]+)期$/, (n) => `Issue ${n}`],
    [/^第([一二三四五六七八九十\d]+)页$/, (n) => `p. ${n}`],
  ];
  for (const [pattern, format] of patterns) {
    const match = pattern.exec(trimmed);
    if (match) return format(numeralToArabic(match[1]));
  }
  return toPinyin(trimmed);
}

/** 文献标题/出版者等引用信息：英文界面含中文时按拼音转写，便于拉丁字母阅读。 */
export function citationLabel(text: string | null | undefined, locale: "zh" | "en"): string {
  if (!text) return "";
  if (locale === "zh" || !hasCjk(text)) return text;
  return toPinyin(text);
}

/** 尺寸原文（如「纵 100 厘米」）：英文界面替换常见单位与方位词。 */
export function dimensionsLabel(raw: string | null | undefined, locale: "zh" | "en"): string {
  if (!raw) return "";
  if (locale === "zh" || !hasCjk(raw)) return raw;
  return raw
    .replace(/厘米/g, "cm")
    .replace(/毫米/g, "mm")
    .replace(/米/g, "m")
    .replace(/纵/g, "H")
    .replace(/横/g, "W")
    .replace(/宽/g, "W")
    .replace(/高/g, "H")
    .replace(/长/g, "L")
    .replace(/厚/g, "T")
    .replace(/\s+/g, " ")
    .trim();
}
