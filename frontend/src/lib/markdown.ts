/**
 * 笔记 Markdown URL 协议白名单（T65 / T17 §5.3–§5.4）。
 *
 * 与渲染组件分离，便于单测且满足 React Fast Refresh 的“组件文件只导出组件”
 * 约定。返回值 null 表示拒绝；拒绝的 URL 不会生成可点击链接或图片请求。
 */

export type MarkdownUrlKind = "link" | "image";

/** 反斜杠与控制字符：某些浏览器会把 `/\evil.example` 归一为协议相对地址。 */
function hasUnsafePathChars(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (char === "\\" || code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * 允许 http/https 链接、同源根相对路径与页内 #fragment；
 * 图片只允许 https 与同源根相对路径（同源 http 仅用于本地开发）。
 *
 * 用 URL 解析而不是字符串前缀判断，避免 `java\nscript:` 等绕过；
 * `//host` 协议相对地址一律拒绝，防止借当前协议外跳。
 */
export function safeMarkdownUrl(
  value: string | null | undefined,
  kind: MarkdownUrlKind
): string | null {
  if (!value) return null;
  const url = value.trim();
  if (!url) return null;
  if (url.startsWith("//")) return null;
  if (url.startsWith("#")) return kind === "link" ? url : null;
  if (url.startsWith("/")) {
    return hasUnsafePathChars(url) ? null : url;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // 非根相对路径的普通相对链接不在首版白名单内。
    return null;
  }
  if (parsed.protocol === "https:") return url;
  if (parsed.protocol === "http:") {
    if (kind === "link") return url;
    // 生产环境为 https 同源；本地开发允许同源 http 图片。
    return typeof window !== "undefined" && parsed.origin === window.location.origin ? url : null;
  }
  return null;
}
