/**
 * 双语内容的选择与回退规则（T66，后改为中英文严格分离）。
 *
 * 站点约定：
 * - 中文页面是主页面：中文内容原样展示；中文缺失时才回退英文并标注缺译。
 * - 英文页面独立成版：只展示英文；缺译时给出缺译标记，不回退中文正文，
 *   避免同一页面中英混排。
 * - 实体名称（作品、实物、人物、地点、笔记）缺英文时，用 ID 的拼音 slug
 *   或拼音转写替代，保证英文页仍可读。
 * 本模块只做选择与转写，不做翻译。
 */

import type { Strings } from "../i18n/zh";
import type { Locale } from "../i18n/use-locale";
import { hasCjk, pinyinFromId, toPinyin } from "./pinyin";

export type ContentLang = "zh-Hans" | "en";

/** 当前界面语言对应的字段缺失时，实际缺失的语言方向。 */
export type MissingLang = "zh" | "en";

export interface LocalizedValue<T> {
  value: T;
  lang: ContentLang;
  /** 当前语言缺失时非空；当前语言可用时为 null。 */
  missing: MissingLang | null;
}

function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * 选择单段双语文本。
 *
 * - 中文页：中文优先，缺失时回退英文并标记 missing="zh"；
 * - 英文页：只取英文；英文缺失但存在中文时返回空值并标记 missing="en"，
 *   由调用方显示缺译提示，不把中文正文混入英文页面；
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
    return null;
  }
  if (hasEn) return { value: en.trim(), lang: "en", missing: null };
  if (hasZh) return { value: "", lang: "en", missing: "en" };
  return null;
}

/**
 * 选择一组双语条目（待考、编辑按语等）。
 *
 * 空字符串与纯空白条目不计入可用内容，避免渲染空列表项。
 * 英文页缺译时返回空列表并标记 missing="en"，不回退中文条目。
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
    return null;
  }
  if (enItems.length > 0) return { value: enItems, lang: "en", missing: null };
  if (zhItems.length > 0) return { value: [], lang: "en", missing: "en" };
  return null;
}

/** 缺译方向 → 现有界面文案；无缺失时返回 null。 */
export function missingTranslationLabel(missing: MissingLang | null, t: Strings): string | null {
  if (missing === "en") return t.guideMissingEn;
  if (missing === "zh") return t.guideMissingZh;
  return null;
}

/** 实体名称：中文页用中文名；英文页优先英文名，缺失时用 ID 拼音 slug 替代。 */
export function entityName(
  entity: {
    id?: string | null;
    title_zh?: string | null;
    title_en?: string | null;
    name_zh?: string | null;
    name_en?: string | null;
  },
  locale: Locale
): string {
  const zh = (entity.title_zh ?? entity.name_zh ?? "").trim();
  const en = (entity.title_en ?? entity.name_en ?? "").trim();
  if (locale === "zh") return zh || en;
  if (en) return en;
  const fromId = pinyinFromId(entity.id);
  return fromId || en || zh;
}

/** 实体名称对应的语言属性，供 <html lang> 与读屏使用。 */
export function entityLang(locale: Locale): ContentLang {
  return locale === "zh" ? "zh-Hans" : "en";
}

/** 别名列表：中文原样；英文页含中文时按拼音转写。 */
export function entityAliases(
  aliases: readonly string[] | null | undefined,
  locale: Locale
): string[] {
  const items = (aliases ?? []).filter(hasText).map((item) => item.trim());
  if (locale === "zh") return items;
  return items.map((item) => (hasCjk(item) ? toPinyin(item) : item)).filter(Boolean);
}

/** 只有中文的单语短文本（旧称、事件地点原文等）：英文页用拼音替代。 */
export function unilingualLabel(text: string | null | undefined, locale: Locale): string {
  if (!text) return "";
  const trimmed = text.trim();
  if (locale === "zh" || !hasCjk(trimmed)) return trimmed;
  return toPinyin(trimmed);
}

/** 只有中文的单语正文（说明、按语等）：英文页不混排中文，返回 null 由调用方提示缺译。 */
export function unilingualProse(text: string | null | undefined, locale: Locale): string | null {
  if (!hasText(text)) return null;
  const trimmed = text.trim();
  if (locale === "zh" || !hasCjk(trimmed)) return trimmed;
  return null;
}

/** 考证陈述值：英文页不显示中文整句，返回 null 由调用方显示缺译提示。 */
export function claimValueText(value: string | null | undefined, locale: Locale): string | null {
  if (!hasText(value)) return null;
  const trimmed = value.trim();
  if (locale === "zh" || !hasCjk(trimmed)) return trimmed;
  return null;
}

const CLAIM_VOICES_EN: Record<string, string> = {
  主动: "Active",
  被动: "Passive",
  active: "Active",
  passive: "Passive",
};

/** 考证陈述语态：英文页查表；查不到的中文不显示。 */
export function claimVoiceText(voice: string | null | undefined, locale: Locale): string | null {
  if (!hasText(voice)) return null;
  const trimmed = voice.trim();
  if (locale === "zh") return trimmed;
  if (CLAIM_VOICES_EN[trimmed]) return CLAIM_VOICES_EN[trimmed];
  return hasCjk(trimmed) ? null : trimmed;
}
