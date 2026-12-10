/**
 * 长正文/笔记中的精确换行标签例外（`<br>` / `<br/>` / `<br />`）。
 *
 * 安全内核默认用 `skipHtml` 丢弃全部原始 HTML，但已入库的作品正文用
 * 行内 `<br>` 保留引诗换行（如《鲜于昭陵》）。本插件在 mdast 层只把
 * “整个节点恰好是一个换行标签”的 html 节点替换为 break 节点，其余
 * 原始 HTML（script、iframe、任意标签）仍原样交给 skipHtml 丢弃；
 * 不启用 rehype-raw。代码块与行内代码是 Literal，永远不会被改写。
 */

import type { Parent, Root, RootContent } from "mdast";
import type { Plugin } from "unified";

/** 只接受不携带任何属性、内容或空白的换行标签。 */
const EXACT_BREAK_TAG = /^<br\s*\/?>$/i;

function rewriteBreaks(parent: Parent): void {
  const children: RootContent[] = parent.children;
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child.type === "html" && EXACT_BREAK_TAG.test(child.value.trim())) {
      children[index] = { type: "break" };
    } else if ("children" in child) {
      rewriteBreaks(child as Parent);
    }
  }
}

/**
 * remark 插件：把精确的 `<br>` 系标签转成 break 节点（渲染为真正的换行）。
 * 其余原始 HTML 节点保持不变，继续由 `skipHtml` 丢弃。
 */
export const remarkMarkdownBreaks: Plugin<[], Root> = () => (tree: Root) => {
  rewriteBreaks(tree);
};
