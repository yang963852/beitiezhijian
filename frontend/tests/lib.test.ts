/**
 * 标签映射契约：已知枚举返回双语标签，未知值原样显示以便暴露数据缺口，
 * 并保证数据库中的实物类型都有对应文案。
 */

import { describe, expect, it } from "vitest";
import {
  labelOf,
  objectTypesEn,
  objectTypesZh,
  placeKindsEn,
  survivalEn,
  survivalZh,
} from "../src/lib/labels";

describe("labelOf", () => {
  it("maps known values", () => {
    expect(labelOf(survivalZh, "surviving")).toBe("存世");
    expect(labelOf(survivalEn, "unknown")).toBe("Uncertain");
  });

  it("keeps unknown values visible instead of hiding them", () => {
    expect(labelOf(objectTypesZh, "future-type")).toBe("future-type");
  });

  it("renders a dash for missing values", () => {
    expect(labelOf(placeKindsEn, null)).toBe("—");
    expect(labelOf(placeKindsEn, undefined, "n/a")).toBe("n/a");
  });

  it("covers every object type present in the database", () => {
    const db = [
      "original-stele",
      "ink-manuscript",
      "manuscript-copy",
      "rubbing",
      "recarving",
      "bronze-vessel",
      "cliff-inscription",
      "fragment",
    ];
    for (const type of db) {
      expect(objectTypesZh[type]).toBeTruthy();
      expect(objectTypesEn[type]).toBeTruthy();
    }
  });
});
