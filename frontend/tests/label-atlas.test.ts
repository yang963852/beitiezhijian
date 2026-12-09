/**
 * 标签图集（T54）：共享纹理槽位、UV、截断、上限与绘制。
 * jsdom 无真实 canvas，测量与绘制均可注入。
 */

import { describe, expect, it, vi } from "vitest";
import {
  ATLAS_MAX_HEIGHT,
  ATLAS_WIDTH,
  drawLabelAtlas,
  planLabelAtlas,
  sortMarkersForLabels,
  truncateText,
} from "../src/features/chronology/label-atlas";
import { FALLBACK_TIMELINE_THEME } from "../src/features/chronology/theme";
import type { ChronologyMarker } from "../src/features/chronology/timeline-data";

function marker(
  workId: string,
  title: string,
  overrides: Partial<ChronologyMarker> = {}
): ChronologyMarker {
  return {
    workId,
    title,
    titleEn: null,
    kind: "certain",
    startYear: 700,
    endYear: 700,
    isRange: false,
    openStart: false,
    openEnd: false,
    ...overrides,
  };
}

const measure = (text: string) => [...text].length * 20;

function fakeCanvas() {
  const context = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: measure(text) })),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
  };
  return {
    canvas: {
      width: 0,
      height: 0,
      getContext: () => context,
    } as unknown as HTMLCanvasElement,
    context,
  };
}

describe("sortMarkersForLabels", () => {
  it("prioritises ranges, then certain, then approximate, then id", () => {
    const sorted = sortMarkersForLabels([
      marker("c", "c", { kind: "approximate" }),
      marker("b", "b", { kind: "certain" }),
      marker("a", "a", { isRange: true, kind: "range" }),
      marker("d", "d", { kind: "certain" }),
    ]);
    expect(sorted.map((entry) => entry.workId)).toEqual(["a", "b", "d", "c"]);
  });
});

describe("truncateText", () => {
  it("keeps short text and cuts long text with an ellipsis", () => {
    expect(truncateText("曹全碑", 200, measure)).toEqual({
      text: "曹全碑",
      truncated: false,
      width: 60,
    });
    const long = truncateText("一二三四五六七八九十", 100, measure);
    expect(long.truncated).toBe(true);
    expect(long.text.endsWith("…")).toBe(true);
    expect(long.width).toBeLessThanOrEqual(100);
  });
});

describe("planLabelAtlas", () => {
  it("packs slots without overlap and keeps the atlas bounded", () => {
    const plan = planLabelAtlas(
      [
        marker("a", "曹全碑"),
        marker("b", "九成宫醴泉铭"),
        marker("c", "A short English title", { titleEn: null }),
      ],
      { measureText: measure, locale: "zh" }
    );

    expect(plan.width).toBeLessThanOrEqual(ATLAS_WIDTH);
    expect(plan.height).toBeLessThanOrEqual(ATLAS_MAX_HEIGHT);
    expect(plan.slots).toHaveLength(3);
    for (const slot of plan.slots) {
      expect(slot.u0).toBeGreaterThanOrEqual(0);
      expect(slot.u1).toBeLessThanOrEqual(1);
      expect(slot.v0).toBeGreaterThanOrEqual(0);
      expect(slot.v1).toBeLessThanOrEqual(1);
      expect(slot.u0).toBeLessThan(slot.u1);
      expect(slot.v0).toBeLessThan(slot.v1);
      // 世界宽高比与槽位一致，标签文字不会被拉伸。
      expect(slot.worldWidth / slot.worldHeight).toBeCloseTo(slot.width / slot.height, 5);
    }
    for (let i = 0; i < plan.slots.length; i += 1) {
      for (let j = i + 1; j < plan.slots.length; j += 1) {
        const a = plan.slots[i];
        const b = plan.slots[j];
        const overlaps =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("caps labels at 120", () => {
    const markers = Array.from({ length: 121 }, (_, index) => marker(`w-${index}`, `作品${index}`));
    const plan = planLabelAtlas(markers, { measureText: measure });
    expect(plan.slots.length).toBe(120);
    expect(plan.hiddenByCap).toBe(1);
    expect(plan.truncatedCount).toBe(0);
  });

  it("truncates an oversized title instead of growing the slot", () => {
    const plan = planLabelAtlas([marker("a", "长".repeat(60))], {
      measureText: measure,
    });
    expect(plan.slots[0].text.endsWith("…")).toBe(true);
    expect(plan.slots[0].width).toBeLessThanOrEqual(512);
    expect(plan.truncatedCount).toBe(1);
  });

  it("uses English titles when the locale is English and falls back otherwise", () => {
    const markers = [
      marker("a", "曹全碑", { titleEn: "Cao Quan Bei" }),
      marker("b", "九成宫醴泉铭", { titleEn: null }),
    ];
    const english = planLabelAtlas(markers, { measureText: measure, locale: "en" });
    expect(english.slots.map((slot) => slot.text)).toEqual(["Cao Quan Bei", "九成宫醴泉铭"]);
    const chinese = planLabelAtlas(markers, { measureText: measure, locale: "zh" });
    expect(chinese.slots.map((slot) => slot.text)).toEqual(["曹全碑", "九成宫醴泉铭"]);
  });
});

describe("drawLabelAtlas", () => {
  it("draws every planned slot into the shared canvas", () => {
    const fake = fakeCanvas();
    const plan = planLabelAtlas([marker("a", "曹全碑"), marker("b", "石门颂")], {
      measureText: measure,
      locale: "zh",
    });
    const canvas = drawLabelAtlas(plan, {
      createCanvas: () => fake.canvas,
      theme: FALLBACK_TIMELINE_THEME,
    });

    expect(canvas.width).toBe(plan.width);
    expect(canvas.height).toBe(plan.height);
    expect(fake.context.fillRect).toHaveBeenCalledTimes(plan.slots.length);
    expect(fake.context.strokeRect).toHaveBeenCalledTimes(plan.slots.length);
    expect(fake.context.fillText).toHaveBeenCalledTimes(plan.slots.length);
    expect(fake.context.fillText).toHaveBeenCalledWith(
      "曹全碑",
      expect.any(Number),
      expect.any(Number)
    );
  });

  it("throws when 2D context is unavailable", () => {
    const plan = planLabelAtlas([marker("a", "曹全碑")], { measureText: measure });
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => null,
    } as unknown as HTMLCanvasElement;
    expect(() =>
      drawLabelAtlas(plan, {
        createCanvas: () => canvas,
        theme: FALLBACK_TIMELINE_THEME,
      })
    ).toThrow("2D canvas context is unavailable");
  });
});
