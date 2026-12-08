/**
 * 导航配置数据：报头三个入口的路由与文案键。
 *
 * 数据与界面分离：Shell 不硬编码导航项，而是从此配置渲染。
 * 调整入口只需修改此文件，无需改动组件逻辑。
 *
 * labelKey 对应 Strings 接口中的字符串字段名（由 i18n 提供文案）。
 * 仅允许字符串字段，排除函数类型（如 loadError）。
 */

import type { Strings } from "../i18n/zh";

/** Strings 中值为 string 的字段名（排除函数类型字段） */
export type StringKey = {
  [K in keyof Strings]: Strings[K] extends string ? K : never;
}[keyof Strings];

export interface NavItem {
  /** 路由路径；"/" 为首页需 end */
  to: string;
  /** 是否精确匹配（首页需要 end，避免高亮所有路径） */
  end?: boolean;
  /** Strings 接口中的字符串字段名，如 "navMap" → t.navMap */
  labelKey: StringKey;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: "/", end: true, labelKey: "navMap" },
  { to: "/catalogue", labelKey: "navCatalogue" },
  { to: "/library", labelKey: "navNotes" },
] as const;
