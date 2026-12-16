/**
 * URL 语言前缀规则：中文为默认语言，不加前缀；英文使用 /en 前缀。
 *
 * 所有站内路径都按中文基准路径书写，再经 localePath 加前缀，
 * 旧中文链接、查询串与分享链接因此保持不变。
 */

import type { Locale } from "../i18n/use-locale";

export const EN_PREFIX = "/en";

/** 路径是否位于英文前缀下（不区分大小写，按路径段判断）。 */
export function isEnglishPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return lower === EN_PREFIX || lower.startsWith(`${EN_PREFIX}/`);
}

/** 从路径判断当前语言：只有 /en 前缀是英文，其余一律中文。 */
export function localeFromPath(pathname: string): Locale {
  return isEnglishPath(pathname) ? "en" : "zh";
}

/** 去掉 /en 前缀，得到中文基准路径；根路径返回 "/"。 */
export function stripLocalePrefix(pathname: string): string {
  if (!isEnglishPath(pathname)) return pathname;
  const rest = pathname.slice(EN_PREFIX.length);
  return rest === "" ? "/" : rest;
}

/** 给中文基准路径加语言前缀；查询串与锚点原样保留。 */
export function localePath(path: string, locale: Locale): string {
  if (locale === "zh" || !path.startsWith("/")) return path;
  const pathname = path.split(/[?#]/, 1)[0];
  if (isEnglishPath(pathname)) return path;
  // 根路径对应 /en 本身，不带尾斜杠；带查询串时保持 /en?x 形式。
  if (pathname === "/") return `${EN_PREFIX}${path.slice(1)}`;
  return `${EN_PREFIX}${path}`;
}

/** 切换语言后的地址：保留路径、查询串与锚点。 */
export function switchLocaleUrl(
  pathname: string,
  search: string,
  hash: string,
  next: Locale
): string {
  const base = stripLocalePrefix(pathname);
  return `${localePath(base, next)}${search}${hash}`;
}
