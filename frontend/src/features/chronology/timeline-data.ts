import type { Dynasty, WorkSummary } from "../../api/client";
import type { Locale } from "../../i18n/use-locale";
import { workChronology } from "../../lib/chronology";

export interface TreePosition {
  dynastyId: string;
  angle: number;
  left: number;
  workId: string;
}

export interface Branch {
  dynasty: Dynasty;
  works: WorkSummary[];
}

export function formatAxisYear(year: number, locale: Locale): string {
  if (year < 0) return locale === "zh" ? `公元前 ${-year}` : `${-year} BCE`;
  return String(year);
}

/** 并存政权仍按馆藏归属分枝，不用年份猜朝代。 */
export function branchesFor(dynasties: Dynasty[], works: WorkSummary[]): Branch[] {
  const groups = new Map<string, WorkSummary[]>();
  for (const work of works) {
    const items = groups.get(work.dynasty_id) ?? [];
    items.push(work);
    groups.set(work.dynasty_id, items);
  }
  return [...dynasties]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((dynasty) => ({ dynasty, works: groups.get(dynasty.id) ?? [] }));
}

export interface Twig {
  work: WorkSummary;
  root: number;
  x: number;
  side: number;
  undated: boolean;
}

// 公元前一年与公元元年相邻。区间取首个已知边界，题签仍展示原区间。
function serial(year: number) {
  return year > 0 ? year - 1 : year;
}

export function branchLayout({ dynasty, works }: Branch, present: number) {
  const dated: { work: WorkSummary; year: number }[] = [];
  const pending: WorkSummary[] = [];
  for (const work of works) {
    const { anchorYear, numeric } = workChronology(work);
    if (numeric && anchorYear) dated.push({ work, year: anchorYear });
    else pending.push(work);
  }
  dated.sort((a, b) => a.year - b.year);
  const start = Math.min(dynasty.start_year, dated[0]?.year ?? Infinity);
  const end = Math.max(dynasty.end_year ?? present, dated.at(-1)?.year ?? -Infinity);
  const span = Math.max(1, serial(end) - serial(start));
  const length = Math.max(580, dated.length * 106);
  const yearX = (year: number) => 100 + (length * (serial(year) - serial(start))) / span;
  // 同一年共用根部。题签在上下两行依次让位，只移动枝梢，不移动年轴上的刻度。
  const twigs: Twig[] = dated.map(({ work, year }, i) => ({
    work,
    root: yearX(year),
    x: yearX(year),
    side: i % 2 === 0 ? -1 : 1,
    undated: false,
  }));
  const axisEnd = yearX(end);
  // 每行先向前排开，再从右向左收回越界的标签。年轴两端保留半个题签的宽度。
  for (const side of [-1, 1]) {
    const row = twigs.filter((t) => t.side === side);
    let next = 100;
    for (const twig of row) {
      twig.x = Math.max(twig.root, next);
      next = twig.x + 188;
    }
    let bound = axisEnd;
    for (let i = row.length - 1; i >= 0; i--) {
      const twig = row[i];
      twig.x = Math.min(twig.x, bound);
      bound = twig.x - 188;
    }
  }
  const divider = axisEnd + 96;
  pending.forEach((work, i) => {
    const x = divider + 124 + Math.floor(i / 2) * 188;
    twigs.push({ work, root: x - 22, x, side: i % 2 === 0 ? -1 : 1, undated: true });
  });
  const step =
    [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((n) => (length * n) / span >= 100) ??
    2000;
  const ticks = [start];
  for (let y = Math.ceil(start / step) * step; y < end; y += step) {
    if (y !== 0 && yearX(y) - yearX(start) > 82 && axisEnd - yearX(y) > 82) ticks.push(y);
  }
  if (end > start) ticks.push(end);
  return {
    twigs,
    axisEnd,
    divider,
    width: divider + (pending.length ? Math.ceil(pending.length / 2) * 188 + 46 : 0),
    ticks: ticks.map((year) => ({ year, x: yearX(year) })),
    hasPending: pending.length > 0,
  };
}
