/**
 * 导航配置数据：四栏目（访碑、编年、书家、笔记）的路由与文案键。
 *
 * 数据与界面分离：Shell 不硬编码导航项，而是从此配置渲染。
 * `match` 决定栏目归属：详情页不在栏目路径下，也能高亮来源栏目。
 * 路径匹配规则由 isNavItemActive 统一实现，保证全站只有一个当前项。
 *
 * labelKey 对应 Strings 接口中的字符串字段名（由 i18n 提供文案）。
 * 仅允许字符串字段，排除函数类型（如 objectCountLabel）。
 */

import type { Strings } from "../i18n/zh";

/** Strings 中值为 string 的字段名（排除函数类型字段） */
export type StringKey = {
  [K in keyof Strings]: Strings[K] extends string ? K : never;
}[keyof Strings];

export interface NavItem {
  /** 路由路径；"/" 为首页需精确匹配 */
  to: string;
  /** 是否只精确匹配自身（首页） */
  end?: boolean;
  /** 归属该栏目的路径前缀；"/" 只匹配首页本身 */
  match: readonly string[];
  /** Strings 接口中的字符串字段名，如 "navMap" → t.navMap */
  labelKey: StringKey;
  icon: "map" | "time" | "brush" | "book";
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    to: "/",
    end: true,
    match: ["/", "/works", "/objects", "/places"],
    labelKey: "navMap",
    icon: "map",
  },
  { to: "/chronology", match: ["/chronology"], labelKey: "navChronology", icon: "time" },
  { to: "/persons", match: ["/persons"], labelKey: "navPersons", icon: "brush" },
  { to: "/notes", match: ["/notes"], labelKey: "navNotes", icon: "book" },
] as const;

/**
 * 路径是否属于某栏目：前缀匹配按路径段，避免 /notes-x 误命中 /notes。
 * React Router 默认大小写不敏感，因此比较前统一转小写，保证当前项不丢。
 */
function matchesPrefix(pathname: string, prefix: string): boolean {
  const path = pathname.toLowerCase();
  const base = prefix.toLowerCase();
  if (base === "/") return path === "/";
  return path === base || path.startsWith(`${base}/`);
}

/** 当前路径命中的栏目；无匹配时返回 null（如未知路径）。 */
export function activeNavItem(pathname: string): NavItem | null {
  return (
    NAV_ITEMS.find((item) => item.match.some((prefix) => matchesPrefix(pathname, prefix))) ?? null
  );
}
