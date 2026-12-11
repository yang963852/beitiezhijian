/**
 * 后端枚举值 → 界面文案映射。
 *
 * API 有意返回原始值（bei/tie, surviving/unknown 等），
 * 在此处一次性映射为人类可读文案，而非在标记中散布原始代码。
 * 添加后端枚举值只需在此文件中添加对应条目。
 */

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

export function provinceLabel(code: string | null | undefined, locale: "zh" | "en") {
  if (!code) return "";
  return regions.get(code)?.[locale === "zh" ? 0 : 1] ?? code;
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
