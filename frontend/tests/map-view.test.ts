/**
 * 地图视野计算契约：无坐标时回退全国范围，单点放大到城市级，
 * 多点取中心并给出有限缩放，重合点也不能产生 NaN/无限缩放。
 */

import { describe, expect, it } from "vitest";
import { computeView } from "../src/features/map/view";

describe("computeView", () => {
  it("falls back to the national extent with no markers", () => {
    expect(computeView([])).toEqual({ longitude: 104.2, latitude: 35.9, zoom: 4 });
  });

  it("zooms to a single documented place", () => {
    const view = computeView([{ placeId: "p1", longitude: 116.4, latitude: 39.9, label: "北京" }]);
    expect(view.longitude).toBe(116.4);
    expect(view.latitude).toBe(39.9);
    expect(view.zoom).toBe(12);
  });

  it("centres between two distant markers and picks a fitting zoom", () => {
    const view = computeView([
      { placeId: "p1", longitude: 116.4, latitude: 39.9, label: "北京" },
      { placeId: "p2", longitude: 121.5, latitude: 31.2, label: "上海" },
    ]);
    expect(view.longitude).toBeCloseTo(118.95);
    expect(view.latitude).toBeCloseTo(35.55);
    // Two cities ~1000 km apart must not zoom out to the national level.
    expect(view.zoom).toBeGreaterThanOrEqual(4);
    expect(view.zoom).toBeLessThanOrEqual(6);
  });

  it("keeps a finite zoom when two markers share one point", () => {
    const view = computeView([
      { placeId: "p1", longitude: 108.9, latitude: 34.3, label: "A" },
      { placeId: "p2", longitude: 108.9, latitude: 34.3, label: "B" },
    ]);
    expect(view.zoom).toBeGreaterThan(4);
    expect(view.longitude).toBe(108.9);
  });
});
