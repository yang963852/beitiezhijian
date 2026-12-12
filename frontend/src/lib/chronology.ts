/**
 * 编年视图的共享纯函数（T50/T51/T54）。
 *
 * 服务端响应的 `chronology` 块是唯一权威投影；旧响应或测试夹具没有该块时，
 * 才回退到 composition_date 的本地判定（dates.ts，同一套 T15 规则）。
 * 本模块不做请求、不读 URL、不排序。
 */

import type { ChronologyBlock } from "../api/client";
import { describeCompositionDate, type CompositionKind } from "./dates";

/** 年份定位窗口的半宽：year=779 时显示 754–804 年。 */
export const CHRONOLOGY_WINDOW_RADIUS = 25;

export interface ChronologyWindow {
  start: number;
  end: number;
}

/** 以目标年份为中心的闭区间；只用于展示尺度，不进入 URL。 */
export function windowAroundYear(
  year: number,
  radius = CHRONOLOGY_WINDOW_RADIUS
): ChronologyWindow {
  // 公元前 1 年的下一年是公元 1 年，跨界时不能把 0 算入跨度。
  const start = year - radius;
  const end = year + radius;
  return {
    start: year > 0 && start <= 0 ? start - 1 : start,
    end: year < 0 && end >= 0 ? end + 1 : end,
  };
}

/** 把 URL 的 year 定位换算为 T50 的 year_start/year_end 请求参数。 */
export function chronologyWindowQuery(year: number | undefined): Record<string, number> {
  if (year === undefined) return {};
  const { start, end } = windowAroundYear(year);
  return { year_start: start, year_end: end };
}

export interface WorkChronologyInfo {
  kind: CompositionKind;
  startYear: number | null;
  endYear: number | null;
  /** 数值组的排序/定位锚点：点年份，或区间的起点（缺失时用终点）。 */
  anchorYear: number | null;
  /** 是否进入时间轴/年份窗口；dynasty/unknown 为 false。 */
  numeric: boolean;
}

const NUMERIC_KINDS: ReadonlySet<string> = new Set(["certain", "approximate", "range"]);

function fromBlock(block: ChronologyBlock): WorkChronologyInfo {
  const startYear = block.start_year ?? null;
  const endYear = block.end_year ?? null;
  const numeric = NUMERIC_KINDS.has(block.kind);
  const anchorYear =
    block.kind === "certain" || block.kind === "approximate"
      ? startYear
      : numeric
        ? (startYear ?? endYear)
        : null;
  return { kind: block.kind, startYear, endYear, anchorYear, numeric };
}

/**
 * 读取作品的编年信息：优先服务端派生块，缺失时按同一 T15 规则回退。
 * 不把 dynasty/unknown 放到虚构年份。
 */
export interface ChronologyLocation {
  /** 编年页链接：有确年/约年时带 year，否则用朝代定位。 */
  to: string;
  kind: "year" | "dynasty";
  year: number | null;
}

/**
 * 从作品生成编年页入口（T52）。
 *
 * - certain/approximate 且年份为正数：`/chronology?year=Y`；
 * - 区间、仅朝代、待考、公元前（T15 §5.4 不支持负年份 URL 定位）：
 *   `/chronology?dynasty=<id>`；
 * - 不把区间端点或朝代起止年伪装成“确年”。
 */
export function chronologyLocation(work: {
  id?: string;
  chronology?: ChronologyBlock | null;
  composition_date?: Record<string, unknown> | null;
  dynasty_id?: string | null;
}): ChronologyLocation | null {
  const info = workChronology(work);
  const hash = work.id ? `#work-${encodeURIComponent(work.id)}` : "";
  if (
    (info.kind === "certain" || info.kind === "approximate") &&
    info.anchorYear !== null &&
    info.anchorYear > 0
  ) {
    return {
      to: `/chronology?year=${info.anchorYear}${hash}`,
      kind: "year",
      year: info.anchorYear,
    };
  }
  if (work.dynasty_id) {
    return {
      to: `/chronology?dynasty=${encodeURIComponent(work.dynasty_id)}${hash}`,
      kind: "dynasty",
      year: null,
    };
  }
  return null;
}

export function workChronology(work: {
  chronology?: ChronologyBlock | null;
  composition_date?: Record<string, unknown> | null;
}): WorkChronologyInfo {
  if (work.chronology) return fromBlock(work.chronology);

  const info = describeCompositionDate(work.composition_date);
  const numeric = info.kind === "certain" || info.kind === "approximate" || info.kind === "range";
  const anchorYear =
    info.kind === "certain" || info.kind === "approximate"
      ? info.year
      : numeric
        ? (info.startYear ?? info.endYear)
        : null;
  return {
    kind: info.kind,
    startYear: info.startYear,
    endYear: info.endYear,
    anchorYear,
    numeric,
  };
}
