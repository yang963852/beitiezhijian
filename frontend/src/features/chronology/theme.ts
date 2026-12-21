/**
 * 三维场景的语义色读取（T19 §3.2）：Three.js 不解析 Tailwind 类，
 * 从 T12 的 CSS 变量取语义色；取不到时回退 T12 浅色定义值。
 */

export interface TimelineTheme {
  night: boolean;
  canvas: string;
  surface: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  accent: string;
  draft: string;
}

/** T12 浅色令牌的回退值；深色环境下 CSS 变量会覆盖。 */
export const FALLBACK_TIMELINE_THEME: TimelineTheme = {
  night: false,
  canvas: "#edf4f2",
  surface: "#fff",
  ink: "#193735",
  ink2: "#364e4c",
  ink3: "#496260",
  line: "#cddbd6",
  accent: "#aa392b",
  draft: "#836428",
};

export interface StyleReader {
  getPropertyValue(name: string): string;
}

export function themeFromStyle(
  style: StyleReader,
  fallback: TimelineTheme = FALLBACK_TIMELINE_THEME
): TimelineTheme {
  const read = (name: string, value: string): string =>
    style.getPropertyValue(name).trim() || value;
  return {
    night: read("color-scheme", fallback.night ? "dark" : "light") === "dark",
    canvas: read("--color-canvas", fallback.canvas),
    surface: read("--color-surface", fallback.surface),
    ink: read("--color-ink", fallback.ink),
    ink2: read("--color-ink-2", fallback.ink2),
    ink3: read("--color-ink-3", fallback.ink3),
    line: read("--color-line", fallback.line),
    accent: read("--color-accent", fallback.accent),
    draft: read("--color-draft", fallback.draft),
  };
}

/** 从当前文档读取主题色；在无 document 的环境回退浅色值。 */
export function readTimelineTheme(root?: HTMLElement): TimelineTheme {
  if (typeof document === "undefined") return FALLBACK_TIMELINE_THEME;
  const element = root ?? document.documentElement;
  try {
    return themeFromStyle(getComputedStyle(element));
  } catch {
    return FALLBACK_TIMELINE_THEME;
  }
}

/** 把 #rgb/#rrggbb 转成带透明度的 rgba；其它格式原样返回。 */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
  if (short) {
    const [r, g, b] = short.slice(1).map((part) => parseInt(part + part, 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (long) {
    const [r, g, b] = long.slice(1).map((part) => parseInt(part, 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return color;
}
