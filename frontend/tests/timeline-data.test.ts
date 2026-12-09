/**
 * 三维编年纯数据层（T53/T54）：年份映射、区间裁剪、刻度与朝代色带。
 * 不依赖 WebGL / three。
 */

import { describe, expect, it } from "vitest";
import {
  dynastyBands,
  numericMarkers,
  yearTicks,
  yearToY,
} from "../src/features/chronology/timeline-data";

const window = { startYear: 700, endYear: 800 };

function work(
  id: string,
  title: string,
  chronology: Record<string, unknown>,
  composition_date: Record<string, unknown> = {}
) {
  return {
    id,
    title_zh: title,
    title_en: null,
    study_category: "bei",
    dynasty_id: "tang",
    composition_date,
    chronology,
    object_count: 0,
    surviving_object_count: 0,
    collections: [],
  } as never;
}

describe("yearToY", () => {
  it("maps early years to the bottom and late years to the top", () => {
    expect(yearToY(700, window, 6)).toBe(0);
    expect(yearToY(750, window, 6)).toBe(3);
    expect(yearToY(800, window, 6)).toBe(6);
  });

  it("clamps outside years and centres a single-year window", () => {
    expect(yearToY(600, window, 6)).toBe(0);
    expect(yearToY(900, window, 6)).toBe(6);
    expect(yearToY(779, { startYear: 779, endYear: 779 }, 6)).toBe(3);
  });
});

describe("numericMarkers", () => {
  it("keeps numeric works, clips ranges and drops dynasty/unknown", () => {
    const markers = numericMarkers(
      [
        work("a", "确年", { kind: "certain", start_year: 750, end_year: 750 }),
        work("b", "区间", { kind: "range", start_year: 690, end_year: 720 }),
        work("c", "区间外", { kind: "range", start_year: 810, end_year: 820 }),
        work("d", "待考", { kind: "unknown", start_year: null, end_year: null }),
        work("e", "仅朝代", { kind: "dynasty", start_year: null, end_year: null }),
        work("f", "开放区间", { kind: "range", start_year: 780, end_year: null }),
      ],
      window
    );

    expect(markers.map((marker) => marker.workId)).toEqual(["a", "b", "f"]);
    expect(markers[0]).toMatchObject({
      startYear: 750,
      endYear: 750,
      isRange: false,
      openStart: false,
      openEnd: false,
    });
    // 区间跨度被裁剪到窗口，但保留 range 语义。
    expect(markers[1]).toMatchObject({
      startYear: 700,
      endYear: 720,
      isRange: true,
      openStart: false,
      openEnd: false,
    });
    expect(markers[2]).toMatchObject({
      startYear: 780,
      endYear: 800,
      isRange: true,
      openStart: false,
      openEnd: true,
    });
    expect(markers.map((marker) => marker.title)).toEqual(["确年", "区间", "开放区间"]);
  });

  it("does not invent an axis position for malformed data", () => {
    const markers = numericMarkers(
      [
        work("a", "倒置", { kind: "range", start_year: 800, end_year: 700 }),
        work("b", "缺锚点", { kind: "certain", start_year: null, end_year: null }),
      ],
      window
    );
    expect(markers).toEqual([]);
  });
});

describe("yearTicks", () => {
  it("chooses a readable step within the tick budget", () => {
    const ticks = yearTicks(window, 6);
    expect(ticks).toEqual([700, 720, 740, 760, 780, 800]);
    expect(yearTicks({ startYear: 700, endYear: 800 }, 4)).toEqual([700, 725, 750, 775, 800]);
  });

  it("never labels year zero and handles BCE windows", () => {
    const ticks = yearTicks({ startYear: -50, endYear: 50 }, 10);
    expect(ticks).not.toContain(0);
    expect(ticks).toContain(-50);
    expect(ticks).toContain(50);
  });
});

describe("dynastyBands", () => {
  it("clips bands to the window and uses the current locale", () => {
    const bands = dynastyBands(
      [
        {
          id: "tang",
          zh: "唐",
          en: "Tang",
          start_year: 618,
          end_year: 907,
          sort_order: 0,
        },
        {
          id: "open",
          zh: "未定",
          en: "Open",
          start_year: 780,
          end_year: null,
          sort_order: 1,
        },
        {
          id: "outside",
          zh: "外",
          en: "Outside",
          start_year: 900,
          end_year: 950,
          sort_order: 2,
        },
      ],
      window,
      "zh"
    );
    expect(bands).toEqual([
      { id: "tang", label: "唐", startYear: 700, endYear: 800 },
      { id: "open", label: "未定", startYear: 780, endYear: 800 },
    ]);
    expect(dynastyBands([], window, "en")).toEqual([]);
  });
});
