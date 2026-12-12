import { expect, it, vi } from "vitest";
import { Mesh } from "three";
import { createTree } from "../src/features/chronology/scene";
it("builds one independently oriented branch per dynasty and disposes its geometry", () => {
  const items = Array.from({ length: 21 }, (_, i) => ({
    dynasty: { id: String(i), zh: "", en: "", start_year: i + 1, end_year: null, sort_order: i },
    works: [],
  }));
  const model = createTree(items, 375, "#193735");
  expect(model.tips).toHaveLength(items.length);
  const ys = model.tips.map(({ group, tip }) => group.localToWorld(tip.clone()).y);
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  expect(model.tips[0].angle).not.toBe(model.tips[1].angle);
  const mesh = model.tips[1].group.children[0] as Mesh;
  const release = vi.spyOn(mesh.geometry, "dispose");
  model.dispose();
  expect(release).toHaveBeenCalledOnce();
});
