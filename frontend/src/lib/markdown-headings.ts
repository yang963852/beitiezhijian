/**
 * 长正文 Markdown 标题层级映射。
 *
 * 作品背景/导读与人物小传的 Markdown 只使用 ### / ####，而所在
 * `<Section>` 标题是 h2。若直接渲染，h2 之后会出现 h4，形成跳级。
 * 本插件按文档计算层级映射：出现的最小标题层级 → h3，下一个不同
 * 层级 → h4，依此类推，最深不超过 h6。
 *
 * 笔记页保持原有固定“降一级”映射（见 MarkdownNote），不使用本插件。
 */

import type { Heading, Parent, Root } from "mdast";
import type { Plugin } from "unified";

function collectHeadings(parent: Parent, headings: Heading[]): void {
  for (const child of parent.children) {
    if (child.type === "heading") {
      headings.push(child);
    } else if ("children" in child) {
      collectHeadings(child as Parent, headings);
    }
  }
}

/**
 * remark 插件：把文档中的标题整体映射到 h3–h6。
 *
 * 按“不同的标题层级”而不是固定偏移量映射，避免内容只出现
 * ### 与 ##### 时仍留下跳级。
 */
export const remarkShiftHeadings: Plugin<[], Root> = () => (tree: Root) => {
  const headings: Heading[] = [];
  collectHeadings(tree, headings);
  if (headings.length === 0) return;

  const levels = [...new Set(headings.map((heading) => heading.depth))].sort(
    (left, right) => left - right
  );
  const levelMap = new Map<number, Heading["depth"]>();
  levels.forEach((depth, index) => {
    levelMap.set(depth, Math.min(6, 3 + index) as Heading["depth"]);
  });

  for (const heading of headings) {
    const mapped = levelMap.get(heading.depth);
    if (mapped) heading.depth = mapped;
  }
};
