/**
 * URL 安全判定（T47/T48/T49）。
 *
 * 图片：只允许 https 绝对 URL，或同源绝对/相对路径；拒绝协议相对
 * （//host）、反斜杠变体、控制字符与 javascript:/data:/blob:/http: 等。
 * 文献来源：只允许 http/https 绝对 URL。
 *
 * 这些判定只负责协议安全，不代表内容授权；图片展示还须通过
 * T49 的人工授权白名单（src/config/media.ts）。
 */

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** 图片地址是否可安全放入 <img src>。 */
export function isSafeImageUrl(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;
  // 协议相对或反斜杠变体可能被浏览器规范化为外部主机，直接拒绝。
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.startsWith("\\\\")) {
    return false;
  }
  // 显式 scheme 必须是 https:// 绝对形式；其余按同源相对路径处理。
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    return new URL(trimmed, "https://beitie.invalid").protocol === "https:";
  } catch {
    return false;
  }
}

/** 文献来源链接是否可安全放入 <a href>。 */
export function isSafeSourceUrl(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;
  // 文献来源必须是 http(s):// 绝对地址；相对地址与 https:foo 不接受。
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
