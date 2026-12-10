/**
 * 长正文 Markdown 链接映射（作品背景/导读、人物小传）。
 *
 * 内容源使用相对 .md 路径互相引用（`../works/<id>.md` 等），这些路径
 * 在浏览器中会 404，也不属于 `safeMarkdownUrl` 的白名单。本模块在 mdast
 * 层把可识别的链接改写为前端路由：
 * - 处理 link 节点与 definition 节点（引用式链接的 URL 存放在 definition）；
 *   代码块与行内代码是 Literal，不会被解析成链接；
 * - 无法对应前端路由的 .md 链接移除 `<a>`、保留其文字；
 * - 引用式链接的目标无路由时保留原 URL，由 safeMarkdownUrl 退化为纯文字；
 * - 绝对 http(s)、`#fragment` 与根相对路径原样保留，交给 safeMarkdownUrl 复核。
 */

import type { Parent, Root, RootContent } from "mdast";
import type { Plugin } from "unified";

export interface MarkdownLinkOptions {
  /** 人物小传中的裸 `<id>.md` 指向 /persons/<id>；默认（作品正文）移除链接。 */
  barePersonLinks?: boolean;
}

/** 内容命名空间 → 前端路由前缀；sources 没有前端详情页，故不在表中。 */
const NAMESPACE_TARGETS: Record<string, string> = {
  works: "/works/",
  objects: "/objects/",
  people: "/persons/",
  places: "/places/",
  notes: "/notes/",
  catalogue: "/works/",
};

/** 内容里的 ID 可能已百分号编码：先解码再统一编码，避免双重转义。 */
function encodeId(rawId: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(rawId));
  } catch {
    return encodeURIComponent(rawId);
  }
}

/** 去掉链接路径上的 hash 与 query（映射到路由时二者都不保留）。 */
function pathWithoutHashOrQuery(url: string): string {
  const withoutHash = url.split("#", 1)[0] ?? "";
  return withoutHash.split("?", 1)[0] ?? "";
}

/**
 * 把内容中的相对 .md 链接映射为前端路由。
 *
 * 返回 null 表示该链接没有对应页面：调用方应去掉链接、保留文字。
 * 绝对链接、页内 fragment 与根相对路径原样返回，交由安全层判定。
 */
export function mapMarkdownLink(url: string, options: MarkdownLinkOptions = {}): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("#")) return trimmed;
  // 根相对路径（含会被安全层拒绝的 //host）不改写。
  if (trimmed.startsWith("/")) return trimmed;
  // 带协议的绝对链接（http/https/javascript/data/...）由 safeMarkdownUrl 判定。
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;

  const path = pathWithoutHashOrQuery(trimmed);
  if (!path.toLowerCase().endsWith(".md")) return trimmed;

  const bare = /^([^/]+)\.md$/i.exec(path);
  if (bare) {
    return options.barePersonLinks ? `/persons/${encodeId(bare[1])}` : null;
  }

  const namespaced = /^\.\.\/([^/]+)\/([^/]+)\.md$/i.exec(path);
  if (!namespaced) return null;
  const target = NAMESPACE_TARGETS[namespaced[1].toLowerCase()];
  return target ? `${target}${encodeId(namespaced[2])}` : null;
}

/**
 * 递归改写 link / definition 节点；无路由目标时把链接展开为其子节点（保留文字）。
 *
 * 引用式链接 `[文字][id]` 的 URL 在 definition 节点上，因此也要改写；
 * 无路由目标时保留原 URL，交给 safeMarkdownUrl 把链接退化为文字。
 *
 * Code / InlineCode 是 Literal，没有 children，因此代码里的
 * `[x](../works/a.md)` 不会被当作链接改写。
 */
function rewriteLinks(parent: Parent, mapUrl: (url: string) => string | null): void {
  const children: RootContent[] = parent.children;
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child.type === "link") {
      const mapped = mapUrl(child.url);
      if (mapped === null) {
        // 原地展开：文字与强调等行内格式保留，只去掉链接语义。
        children.splice(index, 1, ...child.children);
        index += child.children.length - 1;
      } else {
        child.url = mapped;
        rewriteLinks(child, mapUrl);
      }
    } else if (child.type === "definition") {
      const mapped = mapUrl(child.url);
      if (mapped !== null) child.url = mapped;
    } else if ("children" in child) {
      rewriteLinks(child as Parent, mapUrl);
    }
  }
}

/**
 * remark 插件：按 `mapMarkdownLink` 的规则改写相对 .md 链接。
 * 在 Markdown 解析后的 AST 上工作，不做原始字符串替换。
 */
export function remarkMarkdownLinks(options: MarkdownLinkOptions = {}): Plugin<[], Root> {
  return () => (tree: Root) => {
    rewriteLinks(tree, (url) => mapMarkdownLink(url, options));
  };
}
