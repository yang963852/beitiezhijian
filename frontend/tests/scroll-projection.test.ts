/**
 * 展卷投影（§03）：年尺位置、跨公元前后跳过 0 年、纸层转动与层数上限。
 */

import { describe, expect, it } from "vitest";
import {
  axisRatio,
  axisYear,
  clampScrollAngle,
  paperPath,
  projectScrollPoint,
  rulerX,
  SCROLL_MAX_ANGLE,
  SCROLL_MAX_LAYERS,
  scrollFrame,
} from "../src/features/chronology/scroll-projection";

const window = { startYear: 700, endYear: 800 };

describe("axisRatio", () => {
  it("places years evenly across the window", () => {
    expect(axisRatio(700, window)).toBe(0);
    expect(axisRatio(750, window)).toBe(0.5);
    expect(axisRatio(800, window)).toBe(1);
    expect(axisRatio(900, window)).toBe(1);
    expect(axisRatio(600, window)).toBe(0);
  });

  it("skips the year that does not exist between BCE and CE", () => {
    const crossing = { startYear: -5, endYear: 5 };
    // 公元前 1 年与公元 1 年只隔一个刻度，而不是两个。
    expect(axisRatio(1, crossing) - axisRatio(-1, crossing)).toBeCloseTo(1 / 9);
    expect(axisYear(-1)).toBe(-1);
    expect(axisYear(1)).toBe(0);
  });

  it("centres a single-year window", () => {
    expect(axisRatio(779, { startYear: 779, endYear: 779 })).toBe(0.5);
  });
});

describe("scrollFrame", () => {
  it("keeps the ruler inside the stage and separates layers", () => {
    const frame = scrollFrame(800, 520, 3);
    expect(frame.rulerY).toBeLessThan(520);
    expect(frame.margin + frame.span).toBeCloseTo(800 - frame.margin);
    expect(frame.dy).toBeGreaterThan(0);
  });

  it("uses a fixed margin on narrow screens", () => {
    expect(scrollFrame(400, 520, 3).margin).toBe(39);
  });

  it("keeps the paper size of a three-layer view when fewer layers are compared", () => {
    expect(scrollFrame(800, 520, 1).dy).toBe(scrollFrame(800, 520, 3).dy);
  });
});

describe("projectScrollPoint", () => {
  const frame = scrollFrame(800, 520, 3);

  it("keeps the middle of the middle layer at the centre when seen from the front", () => {
    const point = projectScrollPoint(frame, { ratio: 0.5, layer: 1, angle: 0 });
    expect(point.x).toBeCloseTo(400);
  });

  it("moves a mark sideways when the papers turn, and never moves the ruler", () => {
    const front = projectScrollPoint(frame, { ratio: 0.5, layer: 0, angle: 0 });
    const turned = projectScrollPoint(frame, { ratio: 0.5, layer: 0, angle: 0.5 });
    expect(Math.abs(turned.x - front.x)).toBeGreaterThan(1);
    expect(rulerX(frame, 750, window)).toBe(rulerX(frame, 750, window));
    expect(rulerX(frame, 700, window)).toBeCloseTo(frame.margin);
    expect(rulerX(frame, 800, window)).toBeCloseTo(frame.margin + frame.span);
  });

  it("draws nearer layers lower on the stage", () => {
    const far = projectScrollPoint(frame, { ratio: 0.5, layer: 0, angle: 0 });
    const near = projectScrollPoint(frame, { ratio: 0.5, layer: 2, angle: 0 });
    expect(near.y).toBeGreaterThan(far.y);
  });

  // 纸层转到侧面时一端抬高、一端下沉：上下留白必须容得下最大转角（§03 年尺始终露在纸外）。
  it.each([
    [621, 580],
    [800, 520],
    [340, 490],
    [340, 400],
    [286, 298],
  ])("keeps every paper inside a %ix%i stage and clear of the ruler", (width, height) => {
    const stage = scrollFrame(width, height, SCROLL_MAX_LAYERS);
    expect(stage.dy).toBeGreaterThan(44);
    for (const angle of [-SCROLL_MAX_ANGLE, -0.5, 0, 0.5, SCROLL_MAX_ANGLE]) {
      for (let layer = 0; layer < SCROLL_MAX_LAYERS; layer += 1) {
        for (const depth of [-1, 1]) {
          for (let step = 0; step <= 48; step += 1) {
            const { y } = projectScrollPoint(stage, { ratio: step / 48, layer, depth, angle });
            expect(y).toBeGreaterThan(0);
            expect(y).toBeLessThan(stage.rulerY);
          }
        }
      }
    }
  });
});

describe("clampScrollAngle", () => {
  it("limits the turn so the papers never fold past the side view", () => {
    expect(clampScrollAngle(3)).toBe(SCROLL_MAX_ANGLE);
    expect(clampScrollAngle(-3)).toBe(-SCROLL_MAX_ANGLE);
    expect(clampScrollAngle(0.4)).toBe(0.4);
    expect(clampScrollAngle(Number.NaN)).toBe(0);
  });
});

describe("paperPath", () => {
  it("closes one ribbon per layer", () => {
    const path = paperPath(scrollFrame(800, 520, 2), 0, 0.5);
    expect(path.startsWith("M")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
    expect(path.split("L").length).toBeGreaterThan(40);
  });

  it("caps the comparison at three layers", () => {
    expect(SCROLL_MAX_LAYERS).toBe(3);
  });
});
