/**
 * 标签布局（T54）：纯函数，输出每个作品的柱面角度、世界 Y、可见性与区间条。
 *
 * 规则（T19 §4.2 / §5.2）：
 * - 最多 120 个槽位，区间优先保留跨度，其次确年、约年；
 * - 基础角度按优先级顺序均分 2π，旋转只改变可见性，不改变年份 Y；
 * - 背面（frontness < 0.2）不参与拾取；
 * - 同高度（同年）标签按角度避让，避不开则隐藏，二维列表仍保留入口；
 * - dynasty/unknown 不在 markers 中，不会进入轴。
 */

import type { AtlasSlot } from "./label-atlas";
import { yearToY, type TimelineWindow } from "./timeline-data";

export type LabelHiddenReason = "back" | "collision";

export interface LabelPlacement {
  slot: AtlasSlot;
  workId: string;
  /** 柱面局部角度；实际世界角度 = angle + rotation。 */
  angle: number;
  /** 标签中心的世界 Y（圆柱中心为 0）。 */
  y: number;
  frontness: number;
  visible: boolean;
  hiddenReason: LabelHiddenReason | null;
  /** 区间竖条的世界 Y 端点（点作品为 null）。 */
  barStartY: number | null;
  barEndY: number | null;
}

export interface LabelLayoutOptions {
  radius?: number;
  height?: number;
  /** 圆柱组当前 Y 旋转（弧度）。 */
  rotation?: number;
  /** 低于该前向度视为背面。 */
  minFrontness?: number;
  /** 碰撞避让的角度步长。 */
  angleStep?: number;
}

export const LABEL_RADIUS_EXTRA = 0.08;
export const DEFAULT_MIN_FRONTRNESS = 0.2;
export const DEFAULT_ANGLE_STEP = 0.08;
const COLLISION_PADDING = 0.02;

/** 归一到 [-π, π)。 */
export function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let value = angle % twoPi;
  if (value >= Math.PI) value -= twoPi;
  if (value < -Math.PI) value += twoPi;
  return value;
}

function angularDistance(a: number, b: number): number {
  return Math.abs(normalizeAngle(a - b));
}

export function layoutLabels(
  slots: readonly AtlasSlot[],
  window: TimelineWindow,
  options: LabelLayoutOptions = {}
): LabelPlacement[] {
  const radius = options.radius ?? 1.6;
  const height = options.height ?? 6;
  const rotation = options.rotation ?? 0;
  const minFrontness = options.minFrontness ?? DEFAULT_MIN_FRONTRNESS;
  const angleStep = options.angleStep ?? DEFAULT_ANGLE_STEP;
  const placements: LabelPlacement[] = [];
  const visible: LabelPlacement[] = [];

  slots.forEach((slot, index) => {
    const marker = slot.marker;
    const baseAngle = slots.length > 0 ? (index / slots.length) * Math.PI * 2 : 0;
    const labelHeight = slot.worldHeight;
    const barStartY = marker.isRange
      ? yearToY(marker.startYear, window, height) - height / 2
      : null;
    const barEndY = marker.isRange ? yearToY(marker.endYear, window, height) - height / 2 : null;
    const anchorY = barEndY ?? yearToY(marker.startYear, window, height) - height / 2;
    const y = Math.min(
      height / 2 - labelHeight / 2,
      Math.max(-height / 2 + labelHeight / 2, anchorY + labelHeight / 2)
    );

    const candidateOffsets = [0, angleStep, -angleStep, angleStep * 2, -angleStep * 2];
    let chosen: LabelPlacement | null = null;
    let sawFront = false;

    for (const offset of candidateOffsets) {
      const angle = normalizeAngle(baseAngle + offset);
      const frontness = Math.cos(angle + rotation);
      if (frontness < minFrontness) continue;
      sawFront = true;

      const arcWidth = (slot.worldWidth / radius) * Math.max(frontness, 0.25);
      const collides = visible.some((other) => {
        const verticalOverlap =
          Math.abs(y - other.y) < (labelHeight + other.slot.worldHeight) / 2 + 0.01;
        if (!verticalOverlap) return false;
        const otherArc = (other.slot.worldWidth / radius) * Math.max(other.frontness, 0.25);
        return angularDistance(angle, other.angle) < (arcWidth + otherArc) / 2 + COLLISION_PADDING;
      });

      if (!collides) {
        chosen = {
          slot,
          workId: slot.workId,
          angle,
          y,
          frontness,
          visible: true,
          hiddenReason: null,
          barStartY,
          barEndY,
        };
        break;
      }
    }

    if (chosen) {
      placements.push(chosen);
      visible.push(chosen);
    } else {
      placements.push({
        slot,
        workId: slot.workId,
        angle: normalizeAngle(baseAngle),
        y,
        frontness: Math.cos(baseAngle + rotation),
        visible: false,
        hiddenReason: sawFront ? "collision" : "back",
        barStartY,
        barEndY,
      });
    }
  });

  return placements;
}
