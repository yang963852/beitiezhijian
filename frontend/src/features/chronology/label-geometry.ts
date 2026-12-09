/**
 * 合并四边形几何（T54）：标签和区间条各一套 BufferGeometry 数据。
 *
 * 不 import three；输出 TypedArray + 三角形→workId 表，由 labels.ts 装入
 * three。每个四边形 4 顶点 / 2 三角形；BL/BR/TR 的绕序使法线朝外，
 * 配合 FrontSide 材质时背面射线不命中。隐藏标签不进入几何。
 */

import { DEFAULT_MIN_FRONTRNESS, type LabelPlacement } from "./label-layout";

export interface MergedQuads {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  /** 长度 = indices.length / 3；每项是该三角形的 workId。 */
  pickTable: string[];
}

const EMPTY: MergedQuads = {
  positions: new Float32Array(0),
  uvs: new Float32Array(0),
  indices: new Uint16Array(0),
  pickTable: [],
};

interface Quad {
  workId: string;
  angle: number;
  radius: number;
  yBottom: number;
  yTop: number;
  halfWidth: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

function buildQuads(quads: Quad[]): MergedQuads {
  if (quads.length === 0) return EMPTY;
  const positions = new Float32Array(quads.length * 4 * 3);
  const uvs = new Float32Array(quads.length * 4 * 2);
  const indices = new Uint16Array(quads.length * 6);
  const pickTable: string[] = [];

  quads.forEach((quad, index) => {
    const sin = Math.sin(quad.angle);
    const cos = Math.cos(quad.angle);
    // 切向（角度增大方向）与竖直方向；BL/BR/TR/TL 顺序保证外法线。
    const tangentX = cos;
    const tangentZ = -sin;
    const centerX = quad.radius * sin;
    const centerZ = quad.radius * cos;

    const corners = [
      [centerX - tangentX * quad.halfWidth, quad.yBottom, centerZ - tangentZ * quad.halfWidth],
      [centerX + tangentX * quad.halfWidth, quad.yBottom, centerZ + tangentZ * quad.halfWidth],
      [centerX + tangentX * quad.halfWidth, quad.yTop, centerZ + tangentZ * quad.halfWidth],
      [centerX - tangentX * quad.halfWidth, quad.yTop, centerZ - tangentZ * quad.halfWidth],
    ];
    const uvCorners = [
      [quad.u0, quad.v0],
      [quad.u1, quad.v0],
      [quad.u1, quad.v1],
      [quad.u0, quad.v1],
    ];

    const vertexBase = index * 4;
    for (let corner = 0; corner < 4; corner += 1) {
      const position = vertexBase * 3 + corner * 3;
      positions[position] = corners[corner][0];
      positions[position + 1] = corners[corner][1];
      positions[position + 2] = corners[corner][2];
      const uv = vertexBase * 2 + corner * 2;
      uvs[uv] = uvCorners[corner][0];
      uvs[uv + 1] = uvCorners[corner][1];
    }

    const indexBase = index * 6;
    indices[indexBase] = vertexBase;
    indices[indexBase + 1] = vertexBase + 1;
    indices[indexBase + 2] = vertexBase + 2;
    indices[indexBase + 3] = vertexBase;
    indices[indexBase + 4] = vertexBase + 2;
    indices[indexBase + 5] = vertexBase + 3;
    pickTable.push(quad.workId, quad.workId);
  });

  return { positions, uvs, indices, pickTable };
}

/** 可见标签四边形；UV 来自共享图集槽位。 */
export function buildLabelQuads(
  placements: readonly LabelPlacement[],
  radius: number
): MergedQuads {
  const quads: Quad[] = [];
  for (const placement of placements) {
    if (!placement.visible) continue;
    const { slot } = placement;
    quads.push({
      workId: placement.workId,
      angle: placement.angle,
      radius,
      yBottom: placement.y - slot.worldHeight / 2,
      yTop: placement.y + slot.worldHeight / 2,
      halfWidth: slot.worldWidth / 2,
      u0: slot.u0,
      v0: slot.v0,
      u1: slot.u1,
      v1: slot.v1,
    });
  }
  return buildQuads(quads);
}

/**
 * 可见区间竖条；窄条也参与拾取，点击条可打开作品。
 *
 * - 标签因碰撞隐藏时仍保留条（跨度入口不消失）；
 * - 单边开放区间在窗口边界留出缺口，避免画成闭合端点（T15 §7.2）。
 */
export function buildBarQuads(
  placements: readonly LabelPlacement[],
  radius: number,
  barWidth = 0.05,
  openEndGap = 0.12
): MergedQuads {
  const quads: Quad[] = [];
  for (const placement of placements) {
    if (placement.frontness < DEFAULT_MIN_FRONTRNESS) continue;
    if (placement.hiddenReason === "back") continue;
    if (placement.barStartY === null || placement.barEndY === null) continue;
    const marker = placement.slot.marker;
    let yBottom = Math.min(placement.barStartY, placement.barEndY);
    let yTop = Math.max(placement.barStartY, placement.barEndY);
    if (marker.openStart) yBottom = Math.min(yBottom + openEndGap, yTop);
    if (marker.openEnd) yTop = Math.max(yTop - openEndGap, yBottom);
    if (yTop - yBottom <= 0) continue;
    quads.push({
      workId: placement.workId,
      angle: placement.angle,
      radius,
      yBottom,
      yTop,
      halfWidth: barWidth / 2,
      u0: 0,
      v0: 0,
      u1: 1,
      v1: 1,
    });
  }
  return buildQuads(quads);
}
