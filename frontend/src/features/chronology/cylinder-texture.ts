/**
 * 圆柱色带/刻度纹理（T19 §3.3 / T53）。
 *
 * 一张按窗口生成的 CanvasTexture：背景 → 朝代半透明色带 → 年份刻度。
 * 尺寸上限 1024×2048；窗口或主题变化时重建，旧纹理由场景释放。
 * 早年在纹理底部，晚年在顶部，与 yearToY 一致。
 */

import type { Dynasty } from "../../api/client";
import type { Locale } from "../../i18n/use-locale";
import {
  dynastyBands,
  type TimelineDynastyBand,
  type TimelineWindow,
  yearTicks,
} from "./timeline-data";
import { withAlpha, type TimelineTheme } from "./theme";

export const CYLINDER_TEXTURE_WIDTH = 1024;
// 展开面宽约为高的 1.68 倍，横向纹理可减轻刻度数字被拉宽的问题。
export const CYLINDER_TEXTURE_HEIGHT = 768;
/** 朝代名与年份刻度沿用全站衬线，避免三维里的字与页面字体不一致。 */
export const CYLINDER_FONT_FAMILY =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif';

export interface CylinderTextureOptions {
  window: TimelineWindow;
  dynasties: readonly Dynasty[];
  theme: TimelineTheme;
  locale: Locale;
  width?: number;
  height?: number;
  /** 测试注入；浏览器默认创建 canvas。 */
  createCanvas?: () => HTMLCanvasElement;
}

export interface CylinderTextureResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  ticks: number[];
  bands: TimelineDynastyBand[];
}

export function formatAxisYear(year: number, locale: Locale): string {
  if (year < 0) {
    return locale === "zh" ? `公元前 ${-year}` : `${-year} BCE`;
  }
  return String(year);
}

function yearPixel(year: number, window: TimelineWindow, height: number): number {
  const span = window.endYear - window.startYear;
  if (span <= 0) return height / 2;
  // 早年在底部（y=height），晚年在顶部（y=0）。
  return height - ((year - window.startYear) / span) * height;
}

/**
 * 绘制圆柱纹理。无法取得 2D 上下文时抛错，由容器决定降级到二维列表，
 * 不静默渲染空场景。
 */
export function buildCylinderTexture(options: CylinderTextureOptions): CylinderTextureResult {
  const width = options.width ?? CYLINDER_TEXTURE_WIDTH;
  const height = options.height ?? CYLINDER_TEXTURE_HEIGHT;
  const createCanvas = options.createCanvas ?? (() => document.createElement("canvas"));
  const canvas = createCanvas();
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("2D canvas context is unavailable");
  }
  const { window, theme, locale } = options;

  context.clearRect(0, 0, width, height);
  context.fillStyle = theme.surface;
  context.fillRect(0, 0, width, height);

  const bands = dynastyBands(options.dynasties, window, locale);
  const bandPalette = [theme.ink3, theme.accent, theme.draft];
  bands.forEach((band, index) => {
    const top = yearPixel(band.endYear, window, height);
    const bottom = yearPixel(band.startYear, window, height);
    const bandHeight = bottom - top;
    context.fillStyle = withAlpha(bandPalette[index % bandPalette.length], 0.14);
    context.fillRect(0, top, width, bandHeight);
    if (bandHeight > 56) {
      context.fillStyle = theme.ink3;
      context.font = `500 ${Math.min(23, Math.floor(bandHeight / 2))}px ${CYLINDER_FONT_FAMILY}`;
      context.textAlign = "left";
      context.textBaseline = "middle";
      context.fillText(band.label, width * 0.5, top + bandHeight / 2);
    }
  });

  const ticks = yearTicks(window, 8);
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.font = `500 20px ${CYLINDER_FONT_FAMILY}`;
  for (const year of ticks) {
    const y = yearPixel(year, window, height);
    context.strokeStyle = withAlpha(theme.line, 0.9);
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
    context.fillStyle = withAlpha(theme.ink2, 0.9);
    context.fillText(formatAxisYear(year, locale), 16, y + 16 > height - 10 ? y - 16 : y + 16);
  }

  return { canvas, width, height, ticks, bands };
}
