/**
 * 星图排布与样式契约：总图两侧留出题签边距、窄屏分行且单人居中，
 * 墨色与转角只由 ID 决定，人数增长时星系权重封顶。
 */

import { describe, expect, it } from "vitest";
import { starPositions, starStyle } from "../src/features/stars/sky";

describe("星图题签与星点", () => {
  it.each([true, false])("总图两侧给长题签留白，窄屏 %s", (narrow) => {
    for (let count = 1; count <= 32; count++) {
      const points = starPositions(count, true, narrow);
      expect(points).toHaveLength(count);
      const margin = narrow ? 14 : 7.5;
      expect(points.every(({ x }) => x >= margin && x <= 100 - margin)).toBe(true);
    }
  });

  it("窄屏多位书家分行排布，单人仍在中央", () => {
    expect(starPositions(1, false, true)[0].x).toBe(50);
    const people = starPositions(9, false, true);
    expect(new Set(people.map(({ y }) => y)).size).toBe(3);
    expect(new Set(people.map(({ x, y }) => [x, y].join())).size).toBe(9);
  });

  it("按标识固定墨色与转角，人数增长时限制星系大小", () => {
    const sparse = starStyle("tang", 1);
    const dense = starStyle("tang", 1000);
    expect(dense["--hue"]).toBe(sparse["--hue"]);
    expect(dense["--turn"]).toBe(sparse["--turn"]);
    expect(dense["--weight"]).toBeGreaterThan(sparse["--weight"]);
    expect(dense["--weight"]).toBe(starStyle("tang", 10000)["--weight"]);
  });
});
