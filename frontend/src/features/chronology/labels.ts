/**
 * 三维标签层（T54）：共享图集 + 合并四边形 + 三角形拾取表。
 *
 * 只把当前正面可见、且未被碰撞隐藏的标签装入几何；背面标签不进入
 * mesh，射线自然不会命中。拾取时先看最近命中：若先命中圆柱，说明目标
 * 在背面/被遮挡，返回 null，绝不穿透到后方标签。
 */

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  FrontSide,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  type Intersection,
  type Object3D,
  type Raycaster,
} from "three";
import type { Locale } from "../../i18n/use-locale";
import {
  ATLAS_MAX_PIXEL_RATIO,
  drawLabelAtlas,
  MAX_LABELS,
  planLabelAtlas,
  type AtlasPlan,
  type MeasureText,
} from "./label-atlas";
import { buildBarQuads, buildLabelQuads, type MergedQuads } from "./label-geometry";
import { LABEL_RADIUS_EXTRA, layoutLabels, type LabelPlacement } from "./label-layout";
import type { ChronologyMarker, TimelineWindow } from "./timeline-data";
import type { TimelineTheme } from "./theme";

export interface TimelineLabelsOptions {
  parent: Object3D;
  markers: readonly ChronologyMarker[];
  window: TimelineWindow;
  theme: TimelineTheme;
  locale: Locale;
  radius?: number;
  height?: number;
  createCanvas?: () => HTMLCanvasElement;
  measureText?: MeasureText;
  maxLabels?: number;
}

interface LabelsState {
  markers: readonly ChronologyMarker[];
  window: TimelineWindow;
  theme: TimelineTheme;
  locale: Locale;
}

/**
 * 预分配合并四边形缓冲（T56）：旋转时原位写入顶点/UV/索引，
 * 复用同一 BufferGeometry 与材质，不反复创建/销毁对象。
 */
function createQuadsGeometry(capacity: number): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(capacity * 4 * 3), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(capacity * 4 * 2), 2));
  geometry.setIndex(new BufferAttribute(new Uint16Array(capacity * 6), 1));
  geometry.setDrawRange(0, 0);
  return geometry;
}

function applyQuads(mesh: Mesh, quads: MergedQuads, capacity: number): void {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position") as BufferAttribute;
  const uv = geometry.getAttribute("uv") as BufferAttribute;
  const index = geometry.getIndex() as BufferAttribute;

  if (quads.positions.length > capacity * 4 * 3) {
    // 理论上不会发生（图集上限 120）；防御性回退，保持正确性。
    mesh.geometry = createQuadsGeometry(quads.positions.length / 12);
    applyQuads(mesh, quads, quads.positions.length / 12);
    geometry.dispose();
    return;
  }

  (position.array as Float32Array).set(quads.positions);
  (uv.array as Float32Array).set(quads.uvs);
  (index.array as Uint16Array).set(quads.indices);
  position.needsUpdate = true;
  uv.needsUpdate = true;
  index.needsUpdate = true;
  geometry.setDrawRange(0, quads.indices.length);
  geometry.computeBoundingSphere();
  mesh.visible = quads.indices.length > 0;
}

/**
 * 最近命中解析（纯函数，便于测试）：
 * - 圆柱在前 → null（背面/遮挡）；
 * - 标签/条在前 → 按 faceIndex 查表；
 * - 距离几乎相同 → 标签优先于区间条，再按 workId 码元序保证确定。
 */
export function resolveTimelinePick(
  hits: readonly Intersection[],
  labelMesh: Object3D,
  barMesh: Object3D,
  cylinderMesh: Object3D,
  labelPick: readonly string[],
  barPick: readonly string[]
): string | null {
  if (hits.length === 0) return null;
  const sorted = [...hits].sort((a, b) => a.distance - b.distance);
  const nearest = sorted[0];
  if (nearest.object === cylinderMesh) return null;

  const tied = sorted.filter((hit) => Math.abs(hit.distance - nearest.distance) <= 1e-4);
  const candidates: Array<{ workId: string; kind: 0 | 1 }> = [];
  for (const hit of tied) {
    const face = hit.faceIndex ?? -1;
    if (face < 0) continue;
    if (hit.object === labelMesh) {
      const workId = labelPick[face];
      if (workId) candidates.push({ workId, kind: 0 });
    } else if (hit.object === barMesh) {
      const workId = barPick[face];
      if (workId) candidates.push({ workId, kind: 1 });
    }
  }
  if (candidates.length === 0) return null;
  // 近距并列时标签优先于区间条，再按 workId 码元序保证确定。
  candidates.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind - b.kind;
    return a.workId < b.workId ? -1 : a.workId > b.workId ? 1 : 0;
  });
  return candidates[0].workId;
}

export class TimelineLabels {
  readonly labelMesh: Mesh;
  readonly barMesh: Mesh;

  private readonly parent: Object3D;
  private readonly radius: number;
  private readonly height: number;
  private readonly createCanvas?: () => HTMLCanvasElement;
  private readonly measureText?: MeasureText;
  private readonly maxLabels?: number;
  private state: LabelsState;
  private plan: AtlasPlan;
  private texture: CanvasTexture;
  private placements: LabelPlacement[] = [];
  private labelPick: string[] = [];
  private barPick: string[] = [];
  private rotation = 0;
  private disposed = false;

  constructor(options: TimelineLabelsOptions) {
    this.parent = options.parent;
    this.radius = options.radius ?? 1.6;
    this.height = options.height ?? 6;
    this.createCanvas = options.createCanvas;
    this.measureText = options.measureText;
    this.maxLabels = options.maxLabels;
    this.state = {
      markers: options.markers,
      window: options.window,
      theme: options.theme,
      locale: options.locale,
    };

    this.plan = this.buildPlan();
    const canvas = drawLabelAtlas(this.plan, {
      createCanvas: this.createCanvas,
      theme: this.state.theme,
    });
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.needsUpdate = true;

    this.labelMesh = new Mesh(
      createQuadsGeometry(MAX_LABELS),
      new MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        side: FrontSide,
        toneMapped: false,
      })
    );
    this.barMesh = new Mesh(
      createQuadsGeometry(MAX_LABELS),
      new MeshBasicMaterial({
        color: this.state.theme.accent,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        side: FrontSide,
        toneMapped: false,
      })
    );
    this.labelMesh.frustumCulled = false;
    this.barMesh.frustumCulled = false;
    // 透明对象不写深度；显式顺序保证细条不会覆盖标签文字。
    this.barMesh.renderOrder = 1;
    this.labelMesh.renderOrder = 2;
    this.parent.add(this.labelMesh, this.barMesh);
    this.rebuild();

    // 首帧几何的旧 BufferGeometry 是空对象；setGeometry 已释放。
  }

  setRotation(rotation: number): void {
    if (this.disposed || rotation === this.rotation) return;
    this.rotation = rotation;
    this.rebuild();
  }

  /** 窗口/主题/语言/作品变化：重建图集与几何；旋转状态保留。 */
  update(update: Partial<Pick<LabelsState, "markers" | "window" | "theme" | "locale">>): void {
    if (this.disposed) return;
    const next: LabelsState = {
      markers: update.markers ?? this.state.markers,
      window: update.window ?? this.state.window,
      theme: update.theme ?? this.state.theme,
      locale: update.locale ?? this.state.locale,
    };
    const changed =
      next.markers !== this.state.markers ||
      next.window !== this.state.window ||
      next.theme !== this.state.theme ||
      next.locale !== this.state.locale;
    if (!changed) return;
    this.state = next;

    const plan = this.buildPlan();
    const canvas = drawLabelAtlas(plan, {
      createCanvas: this.createCanvas,
      theme: next.theme,
    });
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;

    const previousTexture = this.texture;
    this.plan = plan;
    this.texture = texture;
    const material = this.labelMesh.material as MeshBasicMaterial;
    material.map = texture;
    material.needsUpdate = true;
    (this.barMesh.material as MeshBasicMaterial).color.set(next.theme.accent);
    previousTexture.dispose();
    this.rebuild();
  }

  pick(raycaster: Raycaster, cylinderMesh: Object3D): string | null {
    if (this.disposed) return null;
    const hits = raycaster.intersectObjects([this.labelMesh, this.barMesh, cylinderMesh], false);
    return resolveTimelinePick(
      hits,
      this.labelMesh,
      this.barMesh,
      cylinderMesh,
      this.labelPick,
      this.barPick
    );
  }

  getPlacements(): readonly LabelPlacement[] {
    return this.placements;
  }

  /** 作品在柱面上的本地角度（弧度）；未上轴或不在当前窗口时为 null。 */
  angleOf(workId: string): number | null {
    const placement = this.placements.find((item) => item.workId === workId);
    return placement ? placement.angle : null;
  }

  getHiddenCounts(): { back: number; collision: number; cap: number } {
    let back = 0;
    let collision = 0;
    for (const placement of this.placements) {
      if (placement.visible) continue;
      if (placement.hiddenReason === "back") back += 1;
      else if (placement.hiddenReason === "collision") collision += 1;
    }
    return { back, collision, cap: this.plan.hiddenByCap };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.parent.remove(this.labelMesh, this.barMesh);
    this.labelMesh.geometry.dispose();
    this.barMesh.geometry.dispose();
    (this.labelMesh.material as MeshBasicMaterial).dispose();
    (this.barMesh.material as MeshBasicMaterial).dispose();
    this.texture.dispose();
  }

  private buildPlan(): AtlasPlan {
    return planLabelAtlas(this.state.markers, {
      locale: this.state.locale,
      createCanvas: this.createCanvas,
      measureText: this.measureText,
      maxLabels: this.maxLabels,
      // 高分屏按设备像素比放大图集，标签文字不再发虚。
      pixelRatio:
        typeof window !== "undefined"
          ? Math.min(window.devicePixelRatio || 1, ATLAS_MAX_PIXEL_RATIO)
          : 1,
    });
  }

  private rebuild(): void {
    if (this.disposed) return;
    this.placements = layoutLabels(this.plan.slots, this.state.window, {
      radius: this.radius,
      height: this.height,
      rotation: this.rotation,
    });
    const labelQuads = buildLabelQuads(this.placements, this.radius + LABEL_RADIUS_EXTRA);
    const barQuads = buildBarQuads(this.placements, this.radius + 0.02);
    applyQuads(this.labelMesh, labelQuads, MAX_LABELS);
    applyQuads(this.barMesh, barQuads, MAX_LABELS);
    this.labelPick = labelQuads.pickTable;
    this.barPick = barQuads.pickTable;
  }
}
