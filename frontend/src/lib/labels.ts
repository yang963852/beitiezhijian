/**
 * 后端枚举值 → 界面文案映射。
 *
 * API 有意返回原始值（bei/tie, surviving/unknown 等），
 * 在此处一次性映射为人类可读文案，而非在标记中散布原始代码。
 * 添加后端枚举值只需在此文件中添加对应条目。
 */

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
  unknown: "存亡未详",
};

// 存世状态 → 英文标签
export const survivalEn: Record<string, string> = {
  surviving: "Surviving",
  unknown: "Uncertain",
};

// 实物类型 → 中文标签
export const objectTypesZh: Record<string, string> = {
  "original-stele": "原碑",
  "ink-manuscript": "墨迹稿本",
  "manuscript-copy": "稿本",
  rubbing: "拓本",
  recarving: "重刻",
  "bronze-vessel": "铜器",
  "cliff-inscription": "摩崖石刻",
  fragment: "残石",
};

// 实物类型 → 英文标签
export const objectTypesEn: Record<string, string> = {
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
