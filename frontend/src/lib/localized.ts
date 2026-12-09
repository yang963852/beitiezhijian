/**
 * 双语内容的统一回退规则（T66）。
 *
 * 站点约定：中文专名与原始文本始终保留；当界面语言对应字段缺失时，
 * 回退显示另一语言，并由调用方用明确的缺译标签提示，不静默混排。
 * 本模块只做选择，不做翻译、不推断内容。
 */

import type { Strings } from "../i18n/zh";
import type { Locale } from "../i18n/use-locale";

export type ContentLang = "zh-Hans" | "en";

/** 当前界面语言对应的字段缺失时，实际回退所缺的语言方向。 */
export type MissingLang = "zh" | "en";

export interface LocalizedValue<T> {
  value: T;
  lang: ContentLang;
  /** 当前语言缺失、回退到另一语言时非空；当前语言可用时为 null。 */
  missing: MissingLang | null;
}

function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * 选择单段双语文本。
 *
 * - 界面语言字段可用：优先使用，不提示缺译；
 * - 当前语言缺失、另一语言可用：回退另一语言并标记缺失方向；
 * - 两者都为空：返回 null，由调用方决定是否渲染空态。
 */
export function pickLocalizedText(
  zh: string | null | undefined,
  en: string | null | undefined,
  locale: Locale
): LocalizedValue<string> | null {
  const hasZh = hasText(zh);
  const hasEn = hasText(en);

  if (locale === "zh") {
    if (hasZh) return { value: zh.trim(), lang: "zh-Hans", missing: null };
    if (hasEn) return { value: en.trim(), lang: "en", missing: "zh" };
  } else {
    if (hasEn) return { value: en.trim(), lang: "en", missing: null };
    if (hasZh) return { value: zh.trim(), lang: "zh-Hans", missing: "en" };
  }
  return null;
}

/**
 * 选择一组双语条目（待考、编辑按语等）。
 *
 * 空字符串与纯空白条目不计入可用内容，避免渲染空列表项。
 */
export function pickLocalizedList(
  zh: readonly string[] | null | undefined,
  en: readonly string[] | null | undefined,
  locale: Locale
): LocalizedValue<string[]> | null {
  const zhItems = (zh ?? []).filter(hasText);
  const enItems = (en ?? []).filter(hasText);

  if (locale === "zh") {
    if (zhItems.length > 0) return { value: zhItems, lang: "zh-Hans", missing: null };
    if (enItems.length > 0) return { value: enItems, lang: "en", missing: "zh" };
  } else {
    if (enItems.length > 0) return { value: enItems, lang: "en", missing: null };
    if (zhItems.length > 0) return { value: zhItems, lang: "zh-Hans", missing: "en" };
  }
  return null;
}

/** 缺译方向 → 现有界面文案；无缺失时返回 null。 */
export function missingTranslationLabel(missing: MissingLang | null, t: Strings): string | null {
  if (missing === "en") return t.guideMissingEn;
  if (missing === "zh") return t.guideMissingZh;
  return null;
}
