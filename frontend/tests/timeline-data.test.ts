/**
 * 编年树布局契约：并存与空朝代按 sort_order 保留；同年作品共用根部且密集
 * 题签不裁切；无年代作品分入待考区；年轴跳过公元零年并按朝代开放端延伸。
 */

import { describe, it, expect } from "vitest";
import type { WorkSummary } from "../src/api/client";
import {
  branchLayout,
  branchesFor,
  formatAxisYear,
} from "../src/features/chronology/timeline-data";
const dynasty = { id: "tang", zh: "唐", en: "Tang", start_year: 618, end_year: 907, sort_order: 1 };
function work(year: number | null, id = "work", end = year) {
  return {
    id,
    dynasty_id: "tang",
    chronology: {
      kind: year == null ? "unknown" : year === end ? "certain" : "range",
      start_year: year,
      end_year: end,
    },
  } as WorkSummary;
}
describe("branch layout", () => {
  it("retains parallel and empty dynasties in catalogue order", () => {
    const other = { ...dynasty, id: "other", sort_order: 0 };
    const groups = branchesFor([dynasty, other], [work(632)]);
    expect(groups.map((b) => b.works.length)).toEqual([0, 1]);
  });
  it("fans out dense groups without detaching same-year roots or clipping labels", () => {
    const works = Array.from({ length: 46 }, (_, i) => work(905, String(i)));
    const { twigs, width } = branchLayout({ dynasty, works }, 2026);
    expect(new Set(twigs.map((t) => t.root)).size).toBe(1);
    expect(twigs).toHaveLength(46);
    for (let i = 2; i < twigs.length; i++)
      expect(twigs[i].x - twigs[i - 2].x).toBeGreaterThanOrEqual(184);
    expect(twigs[45].x + 91).toBeLessThanOrEqual(width);
  });
  it("preserves ranges and separates undated works from the dated scale", () => {
    const works = [work(null), work(630, "a", 635), work(730, "b"), work(830, "c")];
    const { twigs, divider } = branchLayout({ dynasty, works }, 2026);
    expect(twigs[1].root - twigs[0].root).toBeCloseTo(twigs[2].root - twigs[1].root);
    expect(twigs[0].work.chronology?.end_year).toBe(635);
    expect(twigs[3].root).toBeGreaterThan(divider);
  });
  it("skips year zero and keeps the present open", () => {
    const { ticks } = branchLayout(
      { dynasty: { ...dynasty, start_year: -5, end_year: null }, works: [] },
      5
    );
    expect(ticks.some((t) => !t.year)).toBe(false);
    expect(ticks.at(-1)?.year).toBe(5);
    expect(formatAxisYear(-5, "zh")).toContain("公元前");
    expect(formatAxisYear(-5, "en")).toContain("BCE");
  });
});
