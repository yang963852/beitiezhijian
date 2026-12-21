/**
 * 编年三维场景几何契约：所有枝干/叶/花苞合并为单个带顶点色的 Mesh，
 * 枝梢垂序与坐标保持可定位，稀疏朝代铺开占满画布，dispose 只释放一次资源。
 */

import { expect, it, vi } from "vitest";
import { Color, Mesh } from "three";
import { createTree } from "../src/features/chronology/scene";
import { FALLBACK_TIMELINE_THEME as theme, themeFromStyle } from "../src/features/chronology/theme";
import type { WorkSummary } from "../src/api/client";
it("merges all branches into one mesh while preserving tip coordinates and disposal", () => {
  const items = Array.from({ length: 21 }, (_, i) => ({
    dynasty: { id: String(i), zh: "", en: "", start_year: i + 1, end_year: null, sort_order: i },
    works: [],
  }));
  const model = createTree(items, 375, theme);
  expect(model.tips).toHaveLength(items.length);
  const ys = model.tips.map(({ group, tip }) => group.localToWorld(tip.clone()).y);
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  expect(model.tips[0].angle).not.toBe(model.tips[1].angle);
  // 空枝组仍供按钮定位使用，几何全部并入唯一 Mesh。
  expect(model.tips.every(({ group }) => group.children.length === 0)).toBe(true);
  const meshes: Mesh[] = [];
  model.tree.traverse((obj) => {
    if (obj instanceof Mesh) meshes.push(obj);
  });
  expect(meshes).toHaveLength(1);
  const geometry = meshes[0].geometry;
  expect(geometry.getAttribute("position").count).toBeGreaterThan(1000);
  expect(geometry.getAttribute("normal")).toBeDefined();
  expect(geometry.getIndex()).not.toBeNull();
  geometry.computeBoundingBox();
  expect(geometry.boundingBox!.min.y).toBeLessThan(100);
  expect(geometry.boundingBox!.max.y).toBeGreaterThan(model.height - 100);
  const release = vi.spyOn(geometry, "dispose");
  model.dispose();
  expect(release).toHaveBeenCalledOnce();
});

it("keeps the brush colours in the merged mesh and spreads sparse branches across the sheet", () => {
  const branches = [1, 2].map((i) => ({
    dynasty: { id: String(i), zh: "", en: "", start_year: i, end_year: null, sort_order: i },
    works: [{} as WorkSummary],
  }));
  const model = createTree(branches, 320, theme);
  const [first, last] = model.tips.map(({ group, tip }) => group.localToWorld(tip.clone()).y);
  expect(last - first).toBeGreaterThan(model.height / 2);
  const mesh = model.tree.children.filter((obj) => obj instanceof Mesh);
  expect(mesh).toHaveLength(1);
  const colors = mesh[0].geometry.getAttribute("color");
  expect(colors.count).toBe(mesh[0].geometry.getAttribute("position").count);
  expect(colors.array.every(Number.isFinite)).toBe(true);
  const tints = new Set(
    Array.from({ length: colors.count }, (_, i) =>
      new Color().fromBufferAttribute(colors, i).getHexString()
    )
  );
  expect(tints).toContain(theme.accent.slice(1));
  expect(tints).toContain(theme.ink3.slice(1));
  // 除枝、叶、花的四种基色，还应保留粗枝上的墨色浓淡。
  expect(tints.size).toBeGreaterThan(4);
  model.dispose();
});

it("lights the bark separately from labels at night without shifting the dynasty targets", () => {
  const branches = [
    {
      dynasty: { id: "test", zh: "", en: "", start_year: 1, end_year: null, sort_order: 1 },
      works: [{} as WorkSummary],
    },
  ];
  const palette = { ...theme, ink: "#ebece9", ink3: "#aebeca", line: "#3c5265" };
  const night = themeFromStyle(
    {
      getPropertyValue: (key) => (key === "color-scheme" ? "dark" : ""),
    },
    palette
  );
  const dayTree = createTree(branches, 375, palette);
  const nightTree = createTree(branches, 375, night);
  const tip = (model: typeof dayTree) =>
    model.tips[0].group.localToWorld(model.tips[0].tip.clone());
  const bark = (model: typeof dayTree) => {
    const mesh = model.tree.children.find((child) => child instanceof Mesh)!;
    return new Color().fromBufferAttribute(mesh.geometry.getAttribute("color"), 0);
  };
  expect(tip(nightTree)).toEqual(tip(dayTree));
  expect(bark(nightTree).r).toBeLessThan(bark(dayTree).r);
  dayTree.dispose();
  nightTree.dispose();
});
