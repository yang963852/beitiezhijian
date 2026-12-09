/**
 * 三维编年的纯数据层（T53/T54）：不 import three、不读 DOM。
 *
 * 契约来源：T15 §3/§7.2、T19 §3/§4。数值组（certain/approximate/range）
 * 才进入时间轴；dynasty/unknown 没有合法轴位置，留在二维列表与待考分组。
 */

import type { Dynasty, WorkSummary } from "../../api/client";
import type { Locale } from "../../i18n/use-locale";
import { workChronology } from "../../lib/chronology";

export interface TimelineWindow {
  startYear: number;
  endYear: number;
}

export interface TimelineDynastyBand {
  id: string;
  label: string;
  /** 已裁剪到窗口内的闭区间。 */
  startYear: number;
  endYear: number;
}

export interface ChronologyMarker {
  workId: string;
  title: string;
  titleEn: string | null;
  kind: "certain" | "approximate" | "range";
  /** 裁剪到窗口后的闭区间；点作品两者相等。 */
  startYear: number;
  endYear: number;
  isRange: boolean;
  /** 单边开放区间：该侧在原始数据中无边界，已裁剪到窗口端点。 */
  openStart: boolean;
  openEnd: boolean;
}

function clamp(value: number, lower: number, upper: number): number {
  return Math.min(Math.max(value, lower), upper);
}

/** 年份→柱面高度（早年在 0，晚年在 height）；单年窗口放在中点。 */
export function yearToY(year: number, window: TimelineWindow, height: number): number {
  const span = window.endYear - window.startYear;
  if (span <= 0) return height / 2;
  const ratio = (clamp(year, window.startYear, window.endYear) - window.startYear) / span;
  return ratio * height;
}

/**
 * 把数值组作品裁剪到窗口；区间保留跨度，开放边按窗口边界裁剪。
 * 窗口外作品不进入三维轴（仍可从二维列表访问）。
 */
export function numericMarkers(
  works: readonly WorkSummary[],
  window: TimelineWindow
): ChronologyMarker[] {
  const markers: ChronologyMarker[] = [];
  for (const work of works) {
    const info = workChronology(work);
    if (!info.numeric) continue;
    // 点作品必须有锚点；缺锚点的畸形块不铺满整个窗口。
    if (info.kind !== "range" && info.anchorYear === null) continue;

    const rawStart = info.kind === "range" ? info.startYear : info.anchorYear;
    const rawEnd = info.kind === "range" ? info.endYear : info.anchorYear;
    const start = rawStart === null ? window.startYear : rawStart;
    const end = rawEnd === null ? window.endYear : rawEnd;
    if (start > end) continue; // 数据错误不修补；由 T50 契约回退到列表
    if (end < window.startYear || start > window.endYear) continue;

    const clippedStart = Math.max(start, window.startYear);
    const clippedEnd = Math.min(end, window.endYear);
    if (clippedStart > clippedEnd) continue;

    markers.push({
      workId: work.id,
      title: work.title_zh,
      titleEn: work.title_en ?? null,
      kind: info.kind as ChronologyMarker["kind"],
      startYear: clippedStart,
      endYear: clippedEnd,
      isRange: info.kind === "range",
      openStart: info.kind === "range" && info.startYear === null,
      openEnd: info.kind === "range" && info.endYear === null,
    });
  }
  return markers;
}

const NICE_YEAR_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

/**
 * 选择刻度间隔，使窗口内刻度不超过 maxTicks。年份 0 不是有效历史纪年，
 * 不作为刻度显示（T15 §3.1）。
 */
export function yearTicks(window: TimelineWindow, maxTicks = 6): number[] {
  const span = Math.abs(window.endYear - window.startYear);
  const step = NICE_YEAR_STEPS.find((candidate) => span / candidate <= maxTicks) ?? 10000;
  const first = Math.ceil(window.startYear / step) * step;
  const ticks: number[] = [];
  for (let year = first; year <= window.endYear; year += step) {
    if (year === 0) continue;
    ticks.push(year);
  }
  if (ticks.length === 0) {
    const middle = Math.round((window.startYear + window.endYear) / 2);
    if (middle !== 0) ticks.push(middle);
  }
  return ticks;
}

/** 朝代色带：裁剪到窗口；end_year 缺失时视为开放到窗口末端。 */
export function dynastyBands(
  dynasties: readonly Dynasty[],
  window: TimelineWindow,
  locale: Locale
): TimelineDynastyBand[] {
  const bands: TimelineDynastyBand[] = [];
  for (const dynasty of dynasties) {
    const start = dynasty.start_year;
    const end = dynasty.end_year ?? window.endYear;
    if (end < window.startYear || start > window.endYear) continue;
    bands.push({
      id: dynasty.id,
      label: locale === "zh" ? dynasty.zh : dynasty.en,
      startYear: Math.max(start, window.startYear),
      endYear: Math.min(end, window.endYear),
    });
  }
  return bands.sort((a, b) => a.startYear - b.startYear);
}
