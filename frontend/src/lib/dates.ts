/**
 * 作品创作年代（composition_date）的统一展示规则（T13 §6.1 / §9.3，T15 §3/§7）。
 *
 * 契约要点：
 * - 服务端 chronology 决定精度，旧语料的 original 与 eraLabel 仅用于展示。
 * - raw 是原始纪年锚点，存在时优先展示；结构化字段只负责定位与补充说明。
 * - 缺 certainty 或出现未识别值时不推断精度，按 era 有无回退。
 * - 有效年份：整数或整数值浮点，0 无效；字符串、null、布尔值无效。
 * - 绝不从 raw、dynasty_id 或朝代起止年猜测年份。
 *
 * 本模块是全站唯一日期文案来源，列表卡片与详情页共用。
 */

import type { ChronologyBlock } from "../api/client";
import type { Locale } from "../i18n/use-locale";
import { eraLabel } from "./labels";
import { hasCjk } from "./pinyin";

export const COMPOSITION_KINDS = ["certain", "approximate", "range", "dynasty", "unknown"] as const;
export type CompositionKind = (typeof COMPOSITION_KINDS)[number];

export interface CompositionDateInfo {
  kind: CompositionKind;
  /** 单点年份（certain / approximate）。 */
  year: number | null;
  /** 区间端点；range 时可为 null 表示该侧无界。 */
  startYear: number | null;
  endYear: number | null;
  raw: string | null;
  era: string | null;
  certainty: string | null;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** 有效年份：整数或整数值浮点，0 与不安全整数无效（T15 §3.1）。 */
function validYear(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value === 0) {
    return null;
  }
  return value;
}

/** 按 T15 §3.1 的冻结顺序判定五类日期。 */
export function describeCompositionDate(
  date: Record<string, unknown> | null | undefined,
  projection?: ChronologyBlock | null
): CompositionDateInfo {
  const block = date ?? {};
  const raw = nonEmptyString(block.raw) ?? nonEmptyString(block.original);
  const era =
    nonEmptyString(block.era) ?? (block.kind === "era" ? nonEmptyString(block.eraLabel) : null);
  const certainty = nonEmptyString(block.certainty);
  const year = validYear(block.year);
  const start = validYear(block.range_start);
  const end = validYear(block.range_end);

  const base = { raw, era, certainty, year: null, startYear: null, endYear: null };

  if (projection) {
    const { kind, start_year, end_year } = projection;
    return {
      ...base,
      kind,
      year: kind === "certain" || kind === "approximate" ? (start_year ?? null) : null,
      startYear: start_year ?? null,
      endYear: end_year ?? null,
    };
  }

  if (certainty === "certain" && year !== null) {
    return { ...base, kind: "certain", year, startYear: year, endYear: year };
  }
  if (certainty === "approximate" && year !== null) {
    return { ...base, kind: "approximate", year, startYear: year, endYear: year };
  }
  if (certainty === "range" && (start !== null || end !== null)) {
    // 倒置区间不交换、不修补，回退到朝代/待考（T15 §3.1）。
    if (start === null || end === null || start <= end) {
      return { ...base, kind: "range", startYear: start, endYear: end };
    }
  }
  if (era) {
    return { ...base, kind: "dynasty" };
  }
  return { ...base, kind: "unknown" };
}

const DATE_TEXT = {
  zh: {
    disputed: "年代有争议",
    production: "制作年代",
    publication: "刊行年代",
    colophon: "题跋年代",
    approximatePrefix: "约 ",
    rangeSeparator: "–",
    before: (year: string) => `早于 ${year}`,
    after: (year: string) => `晚于 ${year}`,
    dynastyOnly: (era: string) => `${era}（仅朝代）`,
    unknown: "待考",
    detailCertain: (year: string) => `确年：${year}`,
    detailApproximate: (year: string) => `约年：${year}`,
    detailRange: (range: string) => `区间：${range}`,
    detailDynasty: (era: string) => `仅朝代：${era}`,
    detailUnknown: "年代待考",
  },
  en: {
    disputed: "Date disputed",
    production: "Production date",
    publication: "Publication date",
    colophon: "Colophon date",
    approximatePrefix: "c. ",
    rangeSeparator: "–",
    before: (year: string) => `before ${year}`,
    after: (year: string) => `after ${year}`,
    dynastyOnly: (era: string) => `${era} (dynasty only)`,
    unknown: "Uncertain",
    detailCertain: (year: string) => `Certain: ${year}`,
    detailApproximate: (year: string) => `Approximate: ${year}`,
    detailRange: (range: string) => `Range: ${range}`,
    detailDynasty: (era: string) => `Dynasty only: ${era}`,
    detailUnknown: "Date uncertain",
  },
} as const;

/** 公元前统一显示为「公元前 N 年 / N BCE」，不暴露负号。 */
function yearText(year: number, locale: Locale): string {
  if (year < 0) {
    return locale === "zh" ? `公元前 ${-year} 年` : `${-year} BCE`;
  }
  return locale === "zh" ? `${year} 年` : String(year);
}

function rangeText(info: CompositionDateInfo, locale: Locale): string {
  const text = DATE_TEXT[locale];
  if (info.startYear !== null && info.endYear !== null) {
    return `${yearText(info.startYear, locale)}${text.rangeSeparator}${yearText(
      info.endYear,
      locale
    )}`;
  }
  if (info.startYear !== null) return text.after(yearText(info.startYear, locale));
  if (info.endYear !== null) return text.before(yearText(info.endYear, locale));
  return text.unknown;
}

/* ── 人物生卒信息（T58 / T60） ─────────────────────────────────────── */

export interface LifeDateEstimateValue {
  kind: "certain" | "approximate" | "range" | "unknown";
  year?: number | null;
  end_year?: number | null;
  raw?: string | null;
}

export interface PersonLifeDatesValue {
  birth?: LifeDateEstimateValue | null;
  death?: LifeDateEstimateValue | null;
}

function lifeYear(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value !== 0 ? value : null;
}

/** 中文纪年原文（如“元丰五年”“约 1012”）；英文界面下优先用结构化年份。 */

/** 单侧生卒估计；无法构造时回退到 raw，再否则返回 null。 */
function lifeEstimateText(
  estimate: LifeDateEstimateValue | null | undefined,
  locale: Locale
): string | null {
  if (!estimate) return null;
  const raw = nonEmptyString(estimate.raw);
  // 中文界面 raw 优先；英文界面若 raw 是中文且存在结构化年份，
  // 改用本地化年份，避免出现 “b. 约 1012” 这类混排。
  // 中文页保留原始纪年；英文页含中文的 raw 不展示，改用结构化年份或朝代英文名。
  const rawText = raw && (locale === "zh" || !hasCjk(raw)) ? raw : null;
  if (rawText && (locale === "zh" || !hasCjk(rawText))) return rawText;
  const year = lifeYear(estimate.year);
  const endYear = lifeYear(estimate.end_year);

  if (estimate.kind === "certain" && year !== null) return yearText(year, locale);
  if (estimate.kind === "approximate" && year !== null) {
    return `${locale === "zh" ? "约 " : "c. "}${yearText(year, locale)}`;
  }
  if (estimate.kind === "range") {
    if (year !== null && endYear !== null) {
      return `${yearText(year, locale)}–${yearText(endYear, locale)}`;
    }
    if (year !== null) {
      return locale === "zh" ? `${yearText(year, locale)} 之后` : `after ${yearText(year, locale)}`;
    }
    if (endYear !== null) {
      return locale === "zh"
        ? `${yearText(endYear, locale)} 之前`
        : `before ${yearText(endYear, locale)}`;
    }
  }
  // 没有结构化年份时，英文页不显示中文 raw。
  return rawText;
}

/**
 * 人物生卒主文案：两侧齐全显示区间，只有一侧时明确“生/卒”，
 * 结构化信息缺失时显示“生卒待考”，绝不从简介或朝代起止年推断。
 */
export function formatPersonLifeDates(
  lifeDates: PersonLifeDatesValue | null | undefined,
  locale: Locale
): string {
  const unknown = locale === "zh" ? "生卒待考" : "Life dates unknown";
  if (!lifeDates) return unknown;
  const birth = lifeEstimateText(lifeDates.birth, locale);
  const death = lifeEstimateText(lifeDates.death, locale);
  // 两侧分开标注“生/卒”，避免“1010–1015–1067”这类歧义区间。
  if (birth && death) {
    return locale === "zh" ? `生 ${birth}；卒 ${death}` : `b. ${birth}; d. ${death}`;
  }
  if (birth) return locale === "zh" ? `生 ${birth}` : `b. ${birth}`;
  if (death) return locale === "zh" ? `卒 ${death}` : `d. ${death}`;
  return unknown;
}

/** 公开笔记发布日期：YYYY-MM-DD 按 UTC 解析，避免时区把日期前移/后移。 */
export function formatPublishedDate(value: string, locale: Locale): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

const APPROXIMATE_PATTERN = /约|大約|大约|前后|可能|circa|\bca\.?|\bc\.\s|approx/i;
// 区间连接符必须处于两个数字之间，避免把“至元”等年号误当区间表达。
const RANGE_PATTERN = /\d.{0,12}[-–—~～至到].{0,12}\d|before|after/i;

/** 主文本：raw 优先；raw 未表达精度时补足最小限定的构造文案。 */
export function formatCompositionDate(
  date: Record<string, unknown> | null | undefined,
  locale: Locale,
  projection?: ChronologyBlock | null
): string {
  const info = describeCompositionDate(date, projection);
  const text = DATE_TEXT[locale];

  const meaning = date?.meaning;
  if (meaning === "production" || meaning === "publication" || meaning === "colophon") {
    // 英文页不显示中文原始纪年，直接按结构化年代输出。
    if (locale === "en" && info.raw && hasCjk(info.raw)) {
      return info.kind === "unknown"
        ? text[meaning]
        : formatCompositionDate({ ...date, meaning: undefined }, locale, projection);
    }
    return info.raw ? `${text.unknown} · ${text[meaning]} ${info.raw}` : text[meaning];
  }
  if (info.certainty === "disputed") {
    const original = info.raw ?? info.era;
    if (original && (locale === "zh" || !hasCjk(original))) {
      return `${original} · ${text.disputed}`;
    }
    return text.disputed;
  }

  // 中文页保持 raw 优先；英文页遇到中文 raw 时改用结构化年份，避免中英混排。
  if (info.raw && (locale === "zh" || !hasCjk(info.raw))) {
    if (info.certainty === "approximate" && !APPROXIMATE_PATTERN.test(info.raw)) {
      return `${text.approximatePrefix}${info.raw}`;
    }
    if (info.kind === "range" && !RANGE_PATTERN.test(info.raw)) {
      const structured = rangeText(info, locale);
      return locale === "zh" ? `${info.raw}（${structured}）` : `${info.raw} (${structured})`;
    }
    return info.raw;
  }

  switch (info.kind) {
    case "certain":
      return yearText(info.year as number, locale);
    case "approximate":
      return `${text.approximatePrefix}${yearText(info.year as number, locale)}`;
    case "range":
      return rangeText(info, locale);
    case "dynasty":
      return text.dynastyOnly(eraLabel(info.era, locale));
    default:
      return text.unknown;
  }
}

/**
 * 详情页的结构化解释：raw 存在时说明精度与数值锚点；
 * raw 缺失时主文本已经是构造文案，无需重复。
 */
export function formatCompositionDateDetail(
  date: Record<string, unknown> | null | undefined,
  locale: Locale,
  projection?: ChronologyBlock | null
): string | null {
  const info = describeCompositionDate(date, projection);
  if (info.certainty === "disputed" || info.kind === "unknown") {
    const note = nonEmptyString(date?.note);
    const visibleNote = note && (locale === "zh" || !hasCjk(note)) ? note : null;
    if (visibleNote || info.certainty === "disputed") return visibleNote;
  }
  if (!info.raw) return null;
  const text = DATE_TEXT[locale];
  switch (info.kind) {
    case "certain":
      return text.detailCertain(yearText(info.year as number, locale));
    case "approximate":
      return text.detailApproximate(yearText(info.year as number, locale));
    case "range":
      return text.detailRange(rangeText(info, locale));
    case "dynasty":
      return text.detailDynasty(eraLabel(info.era, locale));
    default:
      return text.detailUnknown;
  }
}
