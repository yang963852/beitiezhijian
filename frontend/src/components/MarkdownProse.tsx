/**
 * 长正文 Markdown 渲染（作品背景/导读、人物小传）。
 *
 * 与笔记共用 MarkdownContent 的安全边界，另有两处差异：
 * - remark 插件把相对 .md 引用映射为站内路由（无对应页面的链接只留文字）；
 * - 标题按文档映射到 h3–h6，避免在 `<Section>` 的 h2 之后跳级；
 * - 图片一律不渲染，只保留 alt 文字（媒体审批策略）。
 *
 * 排版复用 `.note-markdown`（72ch、1.8 行高、overflow-wrap: anywhere），
 * 次要语言版本加 `.markdown-prose--muted` 降一级颜色。
 */

import { useMemo } from "react";
import type { Options } from "react-markdown";
import { remarkShiftHeadings } from "../lib/markdown-headings";
import { remarkMarkdownLinks } from "../lib/markdown-links";
import { MarkdownContent } from "./MarkdownContent";

export interface MarkdownProseProps {
  markdown: string;
  lang: "zh-Hans" | "en";
  /** 次要语言正文：颜色降一级，避免与主语言争夺注意力。 */
  muted?: boolean;
  /** 人物小传：裸 `<id>.md` 映射到 /persons/<id>；作品正文默认移除链接。 */
  barePersonLinks?: boolean;
}

export function MarkdownProse({
  markdown,
  lang,
  muted = false,
  barePersonLinks = false,
}: MarkdownProseProps) {
  const remarkPlugins = useMemo<Options["remarkPlugins"]>(
    () => [remarkShiftHeadings, remarkMarkdownLinks({ barePersonLinks })],
    [barePersonLinks]
  );
  const className = [
    "note-markdown",
    "markdown-prose",
    "mt-2",
    muted ? "markdown-prose--muted" : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <MarkdownContent
      markdown={markdown}
      lang={lang}
      className={className}
      remarkPlugins={remarkPlugins}
      blockImages
    />
  );
}
