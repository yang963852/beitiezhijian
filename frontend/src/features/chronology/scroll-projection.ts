/**
 * 展卷投影（§03 编年）：年尺固定在屏幕下方，纸层绕竖轴转动，题名始终正对读者。
 *
 * 纯函数，不 import three、不读 DOM：页面与测试共用同一套投影。
 * 横轴等距计年；纵深只用来分开对照的作品；纸的高低与弧度只帮助辨认，不承载信息。
 */

import type { TimelineWindow } from "./timeline-data";

/** 一卷最多摊开三层（§03「正式版先选最多三条对照」）。 */
export const SCROLL_MAX_LAYERS = 3;
export const SCROLL_FRONT_ANGLE = 0;
export const SCROLL_OBLIQUE_ANGLE = 0.5;
export const SCROLL_MAX_ANGLE = 0.9;
/** 横向拖动：整宽拖过三圈才转满，避免轻推就把纸层转到侧面。 */
export const SCROLL_DRAG_TURNS = 3;

const LAYER_DEPTH = 0.65;
const PAPER_HALF_DEPTH = 0.28;
const PERSPECTIVE = 0.105;
const X_SQUASH = 0.88;
const DEPTH_SHIFT_X = 0.3;
const DEPTH_SHIFT_Y = 0.76;
const WAVE = 0.105;
const WAVE_TURNS = Math.PI * 2;
const NARROW_WIDTH = 510;
const NARROW_MARGIN = 39;
/**
 * 上下留白按最大转角取：纸层转到侧面时，一端抬高、一端下沉，
 * 留白不够就会顶出画面上缘或压到年尺上（年尺必须始终露在纸外）。
 */
const CAPTION_HEIGHT = 60;
const RULER_BOTTOM = 43;
const RULER_GAP = 16;
const EDGE_RATIO = 0.7;
const PATH_STEPS = 48;

export interface ScrollFrame {
  width: number;
  height: number;
  margin: number;
  /** 年尺的有效宽度：margin + span = 窗口右端。 */
  span: number;
  rulerY: number;
  layers: number;
  /** 相邻两层在屏幕上的垂直间距；只有一层时取三层视图的间距。 */
  dy: number;
}

export interface ScrollProjectInput {
  /** 年份在窗口内的位置，0 为最早，1 为最晚。 */
  ratio: number;
  /** 层序号：0 最远，越大越靠近读者。 */
  layer: number;
  /** 纸面内的前后位置：-1 后缘，0 纸心，1 前缘。 */
  depth?: number;
  angle: number;
}

export interface ScrollPoint {
  x: number;
  y: number;
}

export function clampScrollAngle(angle: number): number {
  if (!Number.isFinite(angle)) return SCROLL_FRONT_ANGLE;
  return Math.min(Math.max(angle, -SCROLL_MAX_ANGLE), SCROLL_MAX_ANGLE);
}

export function scrollFrame(width: number, height: number, layers: number): ScrollFrame {
  const margin = width < NARROW_WIDTH ? NARROW_MARGIN : width * 0.125;
  const rulerY = height - RULER_BOTTOM;
  const count = Math.max(layers, 1);
  return {
    width,
    height,
    margin,
    span: Math.max(width - margin * 2, 1),
    rulerY,
    layers: count,
    // 少于三层时沿用三层视图的纸幅，纸的大小不随对照件数变化。
    dy:
      Math.max(1, rulerY - CAPTION_HEIGHT - RULER_GAP) / (Math.max(count - 1, 2) + 2 * EDGE_RATIO),
  };
}

/** 纸幅的竖向中心（中间一槽的基线）：空窗口的提示写在这里。 */
export function paperCenterY(frame: ScrollFrame): number {
  return CAPTION_HEIGHT + frame.dy * (EDGE_RATIO + 1);
}

/** 跨公元前后时跳过不存在的 0 年：公元前 1 年与公元 1 年只隔一个刻度。 */
export function axisYear(year: number): number {
  return year > 0 ? year - 1 : year;
}

/** 年份在年尺上的位置（0..1）；超出窗口的年份夹到两端。 */
export function axisRatio(year: number, window: TimelineWindow): number {
  const start = axisYear(window.startYear);
  const span = axisYear(window.endYear) - start;
  if (span <= 0) return 0.5;
  return Math.min(Math.max((axisYear(year) - start) / span, 0), 1);
}

/** 年尺上某个年份的横坐标。 */
export function rulerX(frame: ScrollFrame, year: number, window: TimelineWindow): number {
  return frame.margin + frame.span * axisRatio(year, window);
}

function wave(frame: ScrollFrame, ratio: number, layer: number, depth: number): number {
  return (
    Math.sin(ratio * WAVE_TURNS + layer * 0.6) * frame.dy * WAVE * (1 + depth * PAPER_HALF_DEPTH)
  );
}

/** 纸面上的一点在屏幕上的位置；angle 为绕竖轴的转角（弧度）。 */
export function projectScrollPoint(frame: ScrollFrame, input: ScrollProjectInput): ScrollPoint {
  const paperDepth = (input.depth ?? 0) * PAPER_HALF_DEPTH;
  // 纵深始终按满三层取值：只有一件作品时转动纸面也看得出变化。
  const depth = (input.layer - (SCROLL_MAX_LAYERS - 1) / 2) * LAYER_DEPTH + paperDepth;
  const along = input.ratio - 0.5;
  const sin = Math.sin(input.angle);
  const cos = Math.cos(input.angle);
  const distance = depth * cos + along * sin;
  const x =
    frame.width / 2 +
    (frame.span * (along * cos * X_SQUASH - depth * sin * DEPTH_SHIFT_X)) /
      (1 - distance * PERSPECTIVE);
  // 只有一层时放在中间一槽的位置，纸幅与三层视图一致。
  const slot = frame.layers === 1 ? 1 : input.layer;
  const base = CAPTION_HEIGHT + frame.dy * (EDGE_RATIO + slot);

  const y =
    base +
    paperDepth * frame.dy * 0.98 +
    along * frame.dy * sin * DEPTH_SHIFT_Y +
    wave(frame, input.ratio, input.layer, paperDepth);
  return { x, y };
}

function pointList(points: readonly ScrollPoint[]): string {
  return points.map((point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" L");
}

function sampleEdge(
  frame: ScrollFrame,
  layer: number,
  depth: number,
  angle: number,
  fromRatio = 0,
  toRatio = 1
): ScrollPoint[] {
  const points: ScrollPoint[] = [];
  for (let step = 0; step <= PATH_STEPS; step += 1) {
    const ratio = fromRatio + ((toRatio - fromRatio) * step) / PATH_STEPS;
    points.push(projectScrollPoint(frame, { ratio, layer, depth, angle }));
  }
  return points;
}

/** 沿纸面某条线（depth 固定）从 fromRatio 到 toRatio 的折线。 */
export function paperLinePath(
  frame: ScrollFrame,
  layer: number,
  depth: number,
  angle: number,
  fromRatio = 0,
  toRatio = 1
): string {
  return `M${pointList(sampleEdge(frame, layer, depth, angle, fromRatio, toRatio))}`;
}

/** 一层纸的轮廓：后缘与前缘围成的带子。 */
export function paperPath(frame: ScrollFrame, layer: number, angle: number): string {
  const back = sampleEdge(frame, layer, -1, angle);
  const front = sampleEdge(frame, layer, 1, angle).reverse();
  return `M${pointList(back)} L${pointList(front)} Z`;
}
