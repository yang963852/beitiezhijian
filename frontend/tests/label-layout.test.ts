/**
 * 标签布局（T54）：早下晚上、区间条、背面排除、同年避让与确定性。
 * 纯函数，不依赖 WebGL。
 */

import { describe, expect, it } from "vitest";
import { planLabelAtlas } from "../src/features/chronology/label-atlas";
import { layoutLabels, normalizeAngle } from "../src/features/chronology/label-layout";
import type { ChronologyMarker } from "../src/features/chronology/timeline-data";

const measure = (text: string) => [...text].length * 20;
const window = { startYear: 700, endYear: 800 };

function marker(workId: string, overrides: Partial<ChronologyMarker> = {}): ChronologyMarker {
  return {
    workId,
    title: `作品${workId}`,
    titleEn: null,
    kind: "certain",
    startYear: 750,
    endYear: 750,
    isRange: false,
    openStart: false,
    openEnd: false,
    ...overrides,
  };
}

function slotsFor(markers: ChronologyMarker[]) {
  return planLabelAtlas(markers, {
    measureText: measure,
    locale: "zh",
    worldHeight: 0.16,
  }).slots;
}

describe("normalizeAngle", () => {
  it("wraps to [-pi, pi)", () => {
    expect(normalizeAngle(0)).toBeCloseTo(0);
    expect(normalizeAngle(Math.PI * 2)).toBeCloseTo(0);
    expect(normalizeAngle(Math.PI)).toBeCloseTo(-Math.PI);
    expect(normalizeAngle(-Math.PI * 3)).toBeCloseTo(-Math.PI);
  });
});

describe("layoutLabels", () => {
  it("keeps early years near the bottom and later years near the top", () => {
    const placements = layoutLabels(
      slotsFor([
        marker("early", { startYear: 700, endYear: 700 }),
        marker("late", { startYear: 800, endYear: 800 }),
      ]),
      window,
      { rotation: 0 }
    );
    const early = placements.find((entry) => entry.workId === "early")!;
    const late = placements.find((entry) => entry.workId === "late")!;
    expect(early.y).toBeLessThan(late.y);
    // 2 个槽位：一个正面、一个背面。
    expect(early.visible).toBe(true);
    expect(late.visible).toBe(false);
    expect(late.hiddenReason).toBe("back");
  });

  it("rotation reveals the other side without changing year positions", () => {
    const slots = slotsFor([
      marker("early", { startYear: 700, endYear: 700 }),
      marker("late", { startYear: 800, endYear: 800 }),
    ]);
    const front = layoutLabels(slots, window, { rotation: 0 });
    const back = layoutLabels(slots, window, { rotation: Math.PI });

    const frontEarly = front.find((entry) => entry.workId === "early")!;
    const backEarly = back.find((entry) => entry.workId === "early")!;
    expect(frontEarly.y).toBeCloseTo(backEarly.y);
    expect(frontEarly.visible).toBe(true);
    expect(backEarly.visible).toBe(false);
    const frontLate = front.find((entry) => entry.workId === "late")!;
    const backLate = back.find((entry) => entry.workId === "late")!;
    expect(backLate.visible).toBe(true);
    expect(frontLate.visible).toBe(false);
  });

  it("keeps range spans and anchors the label at the later boundary", () => {
    const [placement] = layoutLabels(
      slotsFor([
        marker("range", {
          kind: "range",
          isRange: true,
          startYear: 700,
          endYear: 750,
        }),
      ]),
      window,
      { rotation: 0 }
    );
    expect(placement.visible).toBe(true);
    expect(placement.barStartY).toBeCloseTo(-3);
    expect(placement.barEndY).toBeCloseTo(0);
    expect(placement.y).toBeGreaterThan(placement.barEndY!);
    expect(placement.y).toBeCloseTo(0.08);
  });

  it("avoids collisions for same-year dense labels and hides only the overflow", () => {
    const markers = Array.from({ length: 10 }, (_, index) =>
      marker(`w-${index}`, { startYear: 750, endYear: 750 })
    );
    const placements = layoutLabels(slotsFor(markers), window, { rotation: 0 });
    const visible = placements.filter((entry) => entry.visible);
    expect(visible.length).toBeGreaterThan(0);
    for (let i = 0; i < visible.length; i += 1) {
      for (let j = i + 1; j < visible.length; j += 1) {
        const a = visible[i];
        const b = visible[j];
        const verticalOverlap =
          Math.abs(a.y - b.y) < (a.slot.worldHeight + b.slot.worldHeight) / 2 + 0.01;
        if (!verticalOverlap) continue;
        const arcA = a.slot.worldWidth / 1.6;
        const arcB = b.slot.worldWidth / 1.6;
        expect(Math.abs(normalizeAngle(a.angle - b.angle))).toBeGreaterThanOrEqual(
          (arcA + arcB) / 2 + 0.02 - 1e-9
        );
      }
    }
    // 所有作品仍然存在于输出中；隐藏的只是三维入口。
    expect(placements).toHaveLength(10);
  });

  it("hides collision overflow but never drops a workId", () => {
    const markers = Array.from({ length: 120 }, (_, index) =>
      marker(`w-${index}`, {
        startYear: 750,
        endYear: 750,
        title: "短标题",
      })
    );
    const placements = layoutLabels(slotsFor(markers), window, {
      rotation: 0,
    });
    expect(placements).toHaveLength(120);
    expect(placements.filter((entry) => entry.hiddenReason === "collision").length).toBeGreaterThan(
      0
    );
    expect(new Set(placements.map((entry) => entry.workId)).size).toBe(120);
  });

  it("is deterministic for the same inputs", () => {
    const slots = slotsFor([
      marker("a", { startYear: 720 }),
      marker("b", { startYear: 730 }),
      marker("c", { startYear: 740 }),
      marker("d", { startYear: 750 }),
    ]);
    const first = layoutLabels(slots, window, { rotation: 0.3 });
    const second = layoutLabels(slots, window, { rotation: 0.3 });
    expect(first).toEqual(second);
  });
});
