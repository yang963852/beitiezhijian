/**
 * 笔记 Markdown 渲染器（T65 / T17 §5）。
 *
 * 安全边界统一由 MarkdownContent 提供：skipHtml、链接/图片协议白名单、
 * 外链 target/rel、图片 lazy/async、渲染异常回退纯文本。
 *
 * 笔记页行为保持不变：
 * - 标题固定降一级（h1→h2 … h5/h6→h6），避免与页面 h1 并列或跳级；
 * - 保留图片渲染能力（地址仍受协议白名单约束）。
 *
 * 本组件用于 /notes/:id 页面（懒加载 chunk）；作品背景/导读与人物小传
 * 使用 MarkdownProse。列表页不会加载 react-markdown。
 */

import type { Components } from "react-markdown";
import { MarkdownContent } from "./MarkdownContent";

// 正文标题整体降一级，避免与页面 h1 形成两个顶级标题或跳级。
const headingComponents: Components = {
  h1: ({ children }) => <h2>{children}</h2>,
  h2: ({ children }) => <h3>{children}</h3>,
  h3: ({ children }) => <h4>{children}</h4>,
  h4: ({ children }) => <h5>{children}</h5>,
  h5: ({ children }) => <h6>{children}</h6>,
  h6: ({ children }) => <h6>{children}</h6>,
};

export function MarkdownNote({ markdown, lang }: { markdown: string; lang: "zh-Hans" | "en" }) {
  return (
    <MarkdownContent
      markdown={markdown}
      lang={lang}
      className="note-markdown"
      components={headingComponents}
    />
  );
}
