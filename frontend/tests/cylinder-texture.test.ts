/**
 * 圆柱纹理（T53）：图集尺寸、朝代色带 / 刻度绘制与缺失上下文降级。
 * jsdom 没有真实 canvas，使用注入的 fake canvas/context。
 */

import { describe, expect, it, vi } from "vitest";
import {
  CYLINDER_TEXTURE_HEIGHT,
  CYLINDER_TEXTURE_WIDTH,
  buildCylinderTexture,
  formatAxisYear,
} from "../src/features/chronology/cylinder-texture";
import { FALLBACK_TIMELINE_THEME } from "../src/features/chronology/theme";

function fakeCanvas() {
  const fillText = vi.fn();
  const fillRect = vi.fn();
  const stroke = vi.fn();
  const context = {
    clearRect: vi.fn(),
    fillRect,
    fillText,
    stroke,
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn((kind: string) => (kind === "2d" ? context : null)),
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, context, fillText, fillRect };
}

const dynasties = [
  {
    id: "tang",
    zh: "唐",
    en: "Tang",
    start_year: 618,
    end_year: 907,
    sort_order: 0,
  },
];

describe("buildCylinderTexture", () => {
  it("draws a bounded texture with dynasty bands and year ticks", () => {
    const fake = fakeCanvas();
    const result = buildCylinderTexture({
      window: { startYear: 700, endYear: 800 },
      dynasties,
      theme: FALLBACK_TIMELINE_THEME,
      locale: "zh",
      createCanvas: () => fake.canvas,
    });

    expect(result.width).toBe(CYLINDER_TEXTURE_WIDTH);
    expect(result.height).toBe(CYLINDER_TEXTURE_HEIGHT);
    expect(fake.canvas.width).toBe(CYLINDER_TEXTURE_WIDTH);
    expect(fake.canvas.height).toBe(CYLINDER_TEXTURE_HEIGHT);
    expect(result.bands).toEqual([{ id: "tang", label: "唐", startYear: 700, endYear: 800 }]);
    expect(result.ticks).toEqual([700, 720, 740, 760, 780, 800]);

    // 背景 + 色带 + 每一条刻度线。
    expect(fake.fillRect).toHaveBeenCalledTimes(2);
    expect(fake.fillText).toHaveBeenCalledWith("唐", expect.any(Number), expect.any(Number));
    for (const [, , y] of fake.fillText.mock.calls) {
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(result.height);
    }
    for (const year of result.ticks) {
      expect(fake.fillText).toHaveBeenCalledWith(
        String(year),
        expect.any(Number),
        expect.any(Number)
      );
    }
  });

  it("formats BCE labels without negative signs", () => {
    expect(formatAxisYear(-221, "zh")).toBe("公元前 221");
    expect(formatAxisYear(-221, "en")).toBe("221 BCE");
    expect(formatAxisYear(779, "zh")).toBe("779");
  });

  it("throws instead of silently rendering an empty scene without 2D", () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => null,
    } as unknown as HTMLCanvasElement;
    expect(() =>
      buildCylinderTexture({
        window: { startYear: 700, endYear: 800 },
        dynasties,
        theme: FALLBACK_TIMELINE_THEME,
        locale: "zh",
        createCanvas: () => canvas,
      })
    ).toThrow("2D canvas context is unavailable");
  });
});
