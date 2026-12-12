/**
 * 标签拾取与合并几何（T54）：三角形表→workId、正面命中、背面/圆柱遮挡、
 * 同名不同 ID、区间条命中与旋转后的可见集合。使用真实 three 数学，
 * 不需要 WebGL（无 WebGLRenderer）。
 */

import { describe, expect, it, vi } from "vitest";
import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Vector3,
  type Intersection,
  type Object3D,
} from "three";
import { planLabelAtlas } from "../src/features/chronology/label-atlas";
import { buildBarQuads, buildLabelQuads } from "../src/features/chronology/label-geometry";
import { layoutLabels } from "../src/features/chronology/label-layout";
import { resolveTimelinePick, TimelineLabels } from "../src/features/chronology/labels";
import { FALLBACK_TIMELINE_THEME } from "../src/features/chronology/theme";
import type { ChronologyMarker } from "../src/features/chronology/timeline-data";

const measure = (text: string) => [...text].length * 20;

function marker(workId: string, overrides: Partial<ChronologyMarker> = {}): ChronologyMarker {
  return {
    workId,
    title: "同名作品",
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
    width: 0,
    height: 0,
    getContext: () => context,
  } as unknown as HTMLCanvasElement;
}

function makeLabels(markers: ChronologyMarker[]) {
  const parent = new Group();
  const labels = new TimelineLabels({
    parent,
    markers,
    window: { startYear: 700, endYear: 800 },
    theme: FALLBACK_TIMELINE_THEME,
    locale: "zh",
    createCanvas: fakeCanvas,
    measureText: measure,
  });
  const cylinder = new Mesh(
    new CylinderGeometry(1.6, 1.6, 6, 64, 1, true),
    new MeshBasicMaterial()
  );
  parent.add(cylinder);
  return { parent, labels, cylinder };
}

function camera() {
  const value = new PerspectiveCamera(45, 800 / 600, 0.1, 100);
  value.position.set(0, 0, 8.5);
  value.lookAt(0, 0, 0);
  value.updateMatrixWorld(true);
  return value;
}

function ndcFor(cameraValue: PerspectiveCamera, world: Vector3) {
  const projected = world.clone().project(cameraValue);
  return { x: projected.x, y: projected.y };
}

function pickAt(
  labels: TimelineLabels,
  cameraValue: PerspectiveCamera,
  cylinder: Object3D,
  world: Vector3
) {
  const raycaster = new Raycaster();
  raycaster.setFromCamera(ndcFor(cameraValue, world), cameraValue);
  return labels.pick(raycaster, cylinder);
}

describe("resolveTimelinePick", () => {
  const labelMesh = {} as Object3D;
  const barMesh = {} as Object3D;
  const cylinder = {} as Object3D;
  const hit = (object: Object3D, distance: number, faceIndex: number): Intersection =>
    ({ object, distance, faceIndex }) as unknown as Intersection;

  it("returns null when the cylinder is the first hit", () => {
    expect(
      resolveTimelinePick(
        [hit(cylinder, 1, 0), hit(labelMesh, 2, 0)],
        labelMesh,
        barMesh,
        cylinder,
        ["w1"],
        []
      )
    ).toBeNull();
  });

  it("maps faceIndex to the label or bar work id", () => {
    expect(
      resolveTimelinePick(
        [hit(labelMesh, 1, 2)],
        labelMesh,
        barMesh,
        cylinder,
        ["w0", "w0", "w1"],
        []
      )
    ).toBe("w1");
    expect(
      resolveTimelinePick([hit(barMesh, 1, 0)], labelMesh, barMesh, cylinder, [], ["w2"])
    ).toBe("w2");
  });

  it("does not penetrate an unknown first hit and breaks ties deterministically", () => {
    expect(
      resolveTimelinePick(
        [hit(labelMesh, 1, 9), hit(labelMesh, 2, 0)],
        labelMesh,
        barMesh,
        cylinder,
        ["w0"],
        []
      )
    ).toBeNull();
    expect(
      resolveTimelinePick(
        [hit(labelMesh, 1, 0), hit(labelMesh, 1, 1)],
        labelMesh,
        barMesh,
        cylinder,
        ["w-b", "w-a"],
        []
      )
    ).toBe("w-a");
    // 标签与区间条同距：标签优先，即使条的目标 ID 字典序更小。
    expect(
      resolveTimelinePick(
        [hit(labelMesh, 1, 0), hit(barMesh, 1, 0)],
        labelMesh,
        barMesh,
        cylinder,
        ["w-label"],
        ["w-bar"]
      )
    ).toBe("w-label");
  });
});

describe("buildLabelQuads", () => {
  it("winds each quad outward and maps both triangles to the work id", () => {
    const slots = planLabelAtlas([marker("w1", { startYear: 750 })], {
      measureText: measure,
    }).slots;
    const [placement] = layoutLabels(slots, { startYear: 700, endYear: 800 });
    const quads = buildLabelQuads([placement], 1.68);

    expect(quads.positions).toHaveLength(12);
    expect(quads.uvs).toHaveLength(8);
    expect(quads.indices).toHaveLength(6);
    expect(quads.pickTable).toEqual(["w1", "w1"]);

    // 第一个三角形 BL→BR→TR 的法线应指向柱面外侧（+Z 附近）。
    const [ax, ay, az] = quads.positions.slice(0, 3);
    const [bx, by, bz] = quads.positions.slice(3, 6);
    const [cx, cy, cz] = quads.positions.slice(6, 9);
    const ab = [bx - ax, by - ay, bz - az];
    const ac = [cx - ax, cy - ay, cz - az];
    const normal = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const center = [(ax + cx) / 2, (ay + cy) / 2, (az + cz) / 2];
    expect(normal[0] * center[0] + normal[1] * center[1] + normal[2] * center[2]).toBeGreaterThan(
      0
    );
  });
});

describe("buildBarQuads", () => {
  it("leaves a gap at an open boundary", () => {
    const slots = planLabelAtlas(
      [
        marker("open", {
          kind: "range",
          isRange: true,
          startYear: 700,
          endYear: 750,
          openStart: true,
        }),
      ],
      { measureText: measure }
    ).slots;
    const [placement] = layoutLabels(slots, { startYear: 700, endYear: 800 });
    const quads = buildBarQuads([placement], 1.62);

    // BL 的 y 从 -3 抬到 -2.88；TL 仍在条端点 0。
    expect(quads.positions[1]).toBeCloseTo(-2.88);
    expect(quads.positions[10]).toBeCloseTo(0);
    expect(quads.pickTable).toEqual(["open", "open"]);
  });

  it("keeps a range bar pickable when its label is collision-hidden", () => {
    const slots = planLabelAtlas(
      [
        marker("range", {
          kind: "range",
          isRange: true,
          startYear: 700,
          endYear: 750,
        }),
      ],
      { measureText: measure }
    ).slots;
    const placement = {
      slot: slots[0],
      workId: "range",
      angle: 0,
      y: 0,
      frontness: 1,
      visible: false,
      hiddenReason: "collision" as const,
      barStartY: -3,
      barEndY: 0,
    };
    const quads = buildBarQuads([placement], 1.62);
    expect(quads.pickTable).toEqual(["range", "range"]);
  });
});

describe("TimelineLabels raycast", () => {
  it("hits the visible label, ignores the back side and keeps unique ids", () => {
    const { parent, labels, cylinder } = makeLabels([
      marker("front", { startYear: 700 }),
      marker("back", { startYear: 750 }),
    ]);
    parent.updateMatrixWorld(true);
    const cameraValue = camera();

    const visible = labels.getPlacements().find((entry) => entry.visible)!;
    expect(visible.workId).toBe("front");
    const world = new Vector3(
      Math.sin(visible.angle) * 1.68,
      visible.y,
      Math.cos(visible.angle) * 1.68
    );
    expect(pickAt(labels, cameraValue, cylinder, world)).toBe("front");

    const hidden = labels.getPlacements().find((entry) => !entry.visible)!;
    const behind = new Vector3(
      Math.sin(hidden.angle) * 1.68,
      hidden.y,
      Math.cos(hidden.angle) * 1.68
    );
    expect(pickAt(labels, cameraValue, cylinder, behind)).toBeNull();

    labels.dispose();
  });

  it("reveals the rotated label and keeps same-title works distinct", () => {
    const { parent, labels, cylinder } = makeLabels([
      marker("w-a", { startYear: 700 }),
      marker("w-b", { startYear: 750 }),
      marker("w-c", { startYear: 800 }),
    ]);
    const rotation = (-Math.PI * 2) / 3;
    labels.setRotation(rotation);
    parent.rotation.y = rotation;
    parent.updateMatrixWorld(true);
    const cameraValue = camera();

    const visible = labels.getPlacements().filter((entry) => entry.visible);
    expect(visible.map((entry) => entry.workId)).toContain("w-b");
    const target = visible.find((entry) => entry.workId === "w-b")!;
    const world = new Vector3(
      Math.sin(target.angle) * 1.68,
      target.y,
      Math.cos(target.angle) * 1.68
    );
    // 局部坐标经父组旋转后投影。
    const worldPosition = labels.labelMesh.localToWorld(world);
    expect(pickAt(labels, cameraValue, cylinder, worldPosition)).toBe("w-b");

    labels.dispose();
  });

  it("picks a visible range bar below the label", () => {
    const { parent, labels, cylinder } = makeLabels([
      marker("range", {
        kind: "range",
        isRange: true,
        startYear: 700,
        endYear: 750,
      }),
    ]);
    parent.updateMatrixWorld(true);
    const cameraValue = camera();

    const placement = labels.getPlacements().find((entry) => entry.visible)!;
    expect(placement.barStartY).not.toBeNull();
    const barWorld = new Vector3(
      Math.sin(placement.angle) * 1.62,
      (placement.barStartY! + placement.barEndY!) / 2,
      Math.cos(placement.angle) * 1.62
    );
    expect(pickAt(labels, cameraValue, cylinder, barWorld)).toBe("range");

    labels.dispose();
  });

  it("reuses the same geometry and material when the wheel rotates", () => {
    const { labels } = makeLabels([
      marker("a", { startYear: 700 }),
      marker("b", { startYear: 750 }),
    ]);
    const labelGeometry = labels.labelMesh.geometry;
    const barGeometry = labels.barMesh.geometry;
    const labelMaterial = labels.labelMesh.material;
    labels.setRotation(Math.PI / 3);
    expect(labels.labelMesh.geometry).toBe(labelGeometry);
    expect(labels.barMesh.geometry).toBe(barGeometry);
    expect(labels.labelMesh.material).toBe(labelMaterial);
    labels.dispose();
  });

  it("reports the local angle of a work so the page can turn it to the front", () => {
    const { labels } = makeLabels([
      marker("a", { startYear: 700 }),
      marker("b", { startYear: 750 }),
    ]);
    const placements = labels.getPlacements();
    expect(labels.angleOf("a")).toBe(placements.find((entry) => entry.workId === "a")!.angle);
    expect(labels.angleOf("b")).toBe(placements.find((entry) => entry.workId === "b")!.angle);
    // 未上轴或不在窗口内的作品没有角度，不给它们编造位置。
    expect(labels.angleOf("missing")).toBeNull();
    labels.dispose();
  });

  it("releases the atlas texture, geometry and meshes on dispose", () => {
    const { parent, labels } = makeLabels([marker("w1")]);
    expect(parent.children).toHaveLength(3); // cylinder + label + bar
    labels.dispose();
    expect(parent.children).toHaveLength(1);
  });
});
