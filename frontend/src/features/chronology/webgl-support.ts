/**
 * WebGL 2 预检（T56）：不 import three，保证主包与页面 chunk 不含三维代码。
 *
 * 浏览器的临时 canvas 会立即通过 WEBGL_lose_context 释放，避免占用
 * 上下文配额。SSR/异常一律视为不支持，页面直接使用二维列表。
 */

export interface WebglSupportOptions {
  createCanvas?: () => HTMLCanvasElement;
}

export function supportsWebgl2(options: WebglSupportOptions = {}): boolean {
  try {
    if (typeof document === "undefined") return false;
    const createCanvas = options.createCanvas ?? (() => document.createElement("canvas"));
    const canvas = createCanvas();
    const context = canvas.getContext("webgl2");
    if (!context) return false;
    const lose = context.getExtension("WEBGL_lose_context");
    lose?.loseContext();
    return true;
  } catch {
    return false;
  }
}
