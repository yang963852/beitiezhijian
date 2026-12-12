/**
 * 标签图集（T54）：最多 120 条共享一张 CanvasTexture。
 *
 * - 固定槽高 64 device px，宽按文字测量后截断（≤512），shelf 打包；
 * - 图集 ≤2048×2048，关闭 mipmap（由 labels.ts 设置）；
 * - UV 约定 flipY=true：v0 = 1 - (y+h)/H，v1 = 1 - y/H；
 * - 世界尺寸保持槽位宽高比，避免文字拉伸；
 * - 2D context / 文字测量可注入，便于 jsdom 测试。
 */

import type { Locale } from "../../i18n/use-locale";
import type { ChronologyMarker } from "./timeline-data";
import { withAlpha, type TimelineTheme } from "./theme";

export const ATLAS_WIDTH = 2048;
export const ATLAS_MAX_HEIGHT = 2048;
export const ATLAS_SLOT_HEIGHT = 64;
export const ATLAS_PADDING = 8;
export const ATLAS_MAX_SLOT_WIDTH = 512;
export const ATLAS_MIN_SLOT_WIDTH = 96;
/** 标签字体与全站衬线保持一致；否则三维里的字会与页面判若两套字体。 */
export const ATLAS_FONT_FAMILY =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif';
export const ATLAS_FONT_SIZE = 30;
export const ATLAS_FONT = `500 ${ATLAS_FONT_SIZE}px ${ATLAS_FONT_FAMILY}`;
/** 图集按设备像素比放大，上限 2，避免高分屏上标签发虚。 */
export const ATLAS_MAX_PIXEL_RATIO = 2;
// 约占柱高的 1/15，让常规桌面视口下正面的题名字高接近正文。
export const ATLAS_WORLD_HEIGHT = 0.4;
export const MAX_LABELS = 120;

export interface AtlasSlot {
  workId: string;
  text: string;
  truncated: boolean;
  /** device pixels; origin top-left. */
  x: number;
  y: number;
  width: number;
  height: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** world units, preserving the slot aspect. */
  worldWidth: number;
  worldHeight: number;
  marker: ChronologyMarker;
}

export interface AtlasPlan {
  width: number;
  height: number;
  slots: AtlasSlot[];
  hiddenByCap: number;
  truncatedCount: number;
  font: string;
  padding: number;
}

export interface MeasureText {
  (text: string): number;
}

export interface AtlasPlanOptions {
  maxLabels?: number;
  width?: number;
  slotHeight?: number;
  padding?: number;
  maxSlotWidth?: number;
  worldHeight?: number;
  measureText?: MeasureText;
  createCanvas?: () => HTMLCanvasElement;
  /** 标签主文本语言：中文优先 title，英文优先 titleEn（缺译回退中文）。 */
  locale?: Locale;
  /** 设备像素比：字号、槽位与图集尺寸按比例放大（默认 1）。 */
  pixelRatio?: number;
}

/** 派生标签排序：区间优先（跨度语义），再确年、约年；同级按锚点与 ID。 */
export function labelPriority(marker: ChronologyMarker): number {
  if (marker.isRange) return 0;
  return marker.kind === "certain" ? 1 : 2;
}

export function sortMarkersForLabels(markers: readonly ChronologyMarker[]): ChronologyMarker[] {
  return [...markers].sort((a, b) => {
    const priority = labelPriority(a) - labelPriority(b);
    if (priority !== 0) return priority;
    if (a.startYear !== b.startYear) return a.startYear - b.startYear;
    if (a.endYear !== b.endYear) return a.endYear - b.endYear;
    return a.workId < b.workId ? -1 : a.workId > b.workId ? 1 : 0;
  });
}

/** 无 canvas 时的保守估算：CJK/全角按 30px，拉丁按 16px。 */
export function estimateTextWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    width += /[⺀-鿿豈-﫿＀-￯]/.test(char) ? 30 : 16;
  }
  return width;
}

function canvasMeasure(createCanvas: () => HTMLCanvasElement, font: string): MeasureText {
  const canvas = createCanvas();
  const context = canvas.getContext("2d");
  if (!context) return estimateTextWidth;
  context.font = font;
  return (text: string) => context.measureText(text).width;
}

/** 二分截断并加省略号；保留完整标题的语义由二维列表承担。 */
export function truncateText(
  text: string,
  maxWidth: number,
  measure: MeasureText
): { text: string; truncated: boolean; width: number } {
  const width = measure(text);
  if (width <= maxWidth) return { text, truncated: false, width };
  const ellipsis = "…";
  let low = 0;
  let high = text.length;
  let best = ellipsis;
  let bestWidth = measure(best);
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const candidate = text.slice(0, middle) + ellipsis;
    const candidateWidth = measure(candidate);
    if (candidateWidth <= maxWidth) {
      best = candidate;
      bestWidth = candidateWidth;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return { text: best, truncated: true, width: bestWidth };
}

function nextPowerOfTwo(value: number): number {
  let result = 256;
  while (result < value) result *= 2;
  return result;
}

export function planLabelAtlas(
  markers: readonly ChronologyMarker[],
  options: AtlasPlanOptions = {}
): AtlasPlan {
  const maxLabels = options.maxLabels ?? MAX_LABELS;
  // 像素比只放大图集与字号，不改变世界尺寸：标签在场景中的大小保持不变。
  const ratio = Math.min(Math.max(options.pixelRatio ?? 1, 1), ATLAS_MAX_PIXEL_RATIO);
  const width = Math.round((options.width ?? ATLAS_WIDTH) * ratio);
  const maxHeight = Math.round(ATLAS_MAX_HEIGHT * ratio);
  const slotHeight = Math.round((options.slotHeight ?? ATLAS_SLOT_HEIGHT) * ratio);
  const padding = Math.round((options.padding ?? ATLAS_PADDING) * ratio);
  const maxSlotWidth = Math.round((options.maxSlotWidth ?? ATLAS_MAX_SLOT_WIDTH) * ratio);
  const minSlotWidth = Math.round(ATLAS_MIN_SLOT_WIDTH * ratio);
  const worldHeight = options.worldHeight ?? ATLAS_WORLD_HEIGHT;
  const font = `500 ${Math.round(ATLAS_FONT_SIZE * ratio)}px ${ATLAS_FONT_FAMILY}`;

  const createCanvas = options.createCanvas ?? (() => document.createElement("canvas"));
  const measure = options.measureText ?? canvasMeasure(createCanvas, font);

  const sorted = sortMarkersForLabels(markers);
  const allowed = sorted.slice(0, maxLabels);
  let hiddenByCap = sorted.length - allowed.length;
  let truncatedCount = 0;

  const slots: AtlasSlot[] = [];
  let cursorX = padding;
  let cursorY = padding;
  let usedHeight = 0;

  for (const marker of allowed) {
    const english = marker.titleEn && marker.titleEn.trim() ? marker.titleEn : null;
    const label = options.locale === "en" && english ? english : marker.title;
    const maxTextWidth = maxSlotWidth - padding * 2;
    const truncated = truncateText(label, maxTextWidth, measure);
    const slotWidth = Math.max(
      minSlotWidth,
      Math.min(maxSlotWidth, Math.ceil(truncated.width) + padding * 2)
    );
    if (cursorX + slotWidth + padding > width) {
      cursorX = padding;
      cursorY += slotHeight + padding;
    }
    if (cursorY + slotHeight + padding > maxHeight) {
      // 空间不足时宁可少画，也不把图集扩到上限之外。
      hiddenByCap += allowed.length - slots.length;
      break;
    }
    if (truncated.truncated) truncatedCount += 1;

    slots.push({
      workId: marker.workId,
      text: truncated.text,
      truncated: truncated.truncated,
      x: cursorX,
      y: cursorY,
      width: slotWidth,
      height: slotHeight,
      u0: cursorX / width,
      v0: 1 - (cursorY + slotHeight) / maxHeight,
      u1: (cursorX + slotWidth) / width,
      v1: 1 - cursorY / maxHeight,
      worldWidth: worldHeight * (slotWidth / slotHeight),
      worldHeight,
      marker,
    });
    cursorX += slotWidth + padding;
    usedHeight = Math.max(usedHeight, cursorY + slotHeight + padding);
  }

  const height = Math.min(maxHeight, nextPowerOfTwo(Math.max(usedHeight, 256)));
  // 实际图集高度通常小于上限；按真实高度重算 v，避免纹理拉伸。
  for (const slot of slots) {
    slot.v0 = 1 - (slot.y + slot.height) / height;
    slot.v1 = 1 - slot.y / height;
  }

  return {
    width,
    height,
    slots,
    hiddenByCap,
    truncatedCount,
    font,
    padding,
  };
}

export interface AtlasDrawOptions {
  createCanvas?: () => HTMLCanvasElement;
  theme: TimelineTheme;
  backgroundAlpha?: number;
}

/** 绘制图集：淡底 + 文字；失败时抛错，由容器回退二维。 */
export function drawLabelAtlas(plan: AtlasPlan, options: AtlasDrawOptions): HTMLCanvasElement {
  const createCanvas = options.createCanvas ?? (() => document.createElement("canvas"));
  const canvas = createCanvas();
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas context is unavailable");

  context.clearRect(0, 0, plan.width, plan.height);
  context.font = plan.font;
  context.textAlign = "left";
  context.textBaseline = "middle";
  for (const slot of plan.slots) {
    context.fillStyle = withAlpha(options.theme.surface, options.backgroundAlpha ?? 0.9);
    context.fillRect(slot.x, slot.y, slot.width, slot.height);
    context.strokeStyle = withAlpha(options.theme.line, 0.9);
    context.lineWidth = 1;
    context.strokeRect(slot.x + 0.5, slot.y + 0.5, slot.width - 1, slot.height - 1);
    context.fillStyle = options.theme.ink;
    context.fillText(slot.text, slot.x + plan.padding, slot.y + slot.height / 2);
  }
  return canvas;
}
