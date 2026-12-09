/**
 * 笔记 Markdown 渲染器（T65 / T17 §5）。
 *
 * 安全边界：
 * - 不启用 rehype-raw；skipHtml 丢弃原始 HTML，脚本/iframe/form/svg 不进入 DOM；
 * - 链接只允许 http/https、同源根相对路径与页内 #fragment；
 * - 图片只允许 https 与同源根相对路径（同源 http 仅用于本地开发）；
 * - 外链统一加 target=_blank + rel=noopener noreferrer，作者不能注入；
 * - 图片统一 lazy/async 与响应式宽度；许可与来源由编辑核实，代码不判断版权；
 * - 渲染异常回退为转义纯文本。
 *
 * 本组件只在 /notes/:id 页面（懒加载 chunk）中使用，列表页不会加载
 * react-markdown。
 */

import { Component, type ReactNode } from "react";
import ReactMarkdown, { type Components, type UrlTransform } from "react-markdown";
import { safeMarkdownUrl } from "../lib/markdown";

const markdownUrlTransform: UrlTransform = (url, key) =>
  safeMarkdownUrl(url, key === "src" ? "image" : "link") ?? "";

const components: Components = {
  // 正文标题整体降一级，避免与页面 h1 形成两个顶级标题或跳级。
  h1: ({ children }) => <h2>{children}</h2>,
  h2: ({ children }) => <h3>{children}</h3>,
  h3: ({ children }) => <h4>{children}</h4>,
  h4: ({ children }) => <h5>{children}</h5>,
  h5: ({ children }) => <h6>{children}</h6>,
  h6: ({ children }) => <h6>{children}</h6>,
  a({ href, children }) {
    const safe = safeMarkdownUrl(href, "link");
    if (!safe) return <span>{children}</span>;
    const external = /^https?:/i.test(safe);
    return (
      <a href={safe} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
        {external && (
          <span aria-hidden="true" className="note-markdown__external">
            {" "}
            ↗
          </span>
        )}
      </a>
    );
  },
  img({ src, alt, title }) {
    const safe = safeMarkdownUrl(src, "image");
    if (!safe) {
      // 拒绝危险/未授权地址：不生成图片请求；有 alt 时保留可读文字。
      return alt ? <span className="note-markdown__blocked-image">{alt}</span> : null;
    }
    return (
      <img
        src={safe}
        alt={alt ?? ""}
        title={title}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
    );
  },
};

/** 渲染异常时回退为转义纯文本，不白屏、不执行未净化内容。 */
class MarkdownErrorBoundary extends Component<
  { markdown: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    console.error("[beitie] markdown render failed", error);
  }

  render(): ReactNode {
    if (this.state.failed) {
      return <pre className="note-markdown__fallback">{this.props.markdown}</pre>;
    }
    return this.props.children;
  }
}

export function MarkdownNote({ markdown, lang }: { markdown: string; lang: "zh-Hans" | "en" }) {
  return (
    <div className="note-markdown" lang={lang}>
      {/* key 使正文变化时重建边界，避免上一篇的渲染失败锁死后续文章。 */}
      <MarkdownErrorBoundary key={`${lang}:${markdown}`} markdown={markdown}>
        <ReactMarkdown skipHtml urlTransform={markdownUrlTransform} components={components}>
          {markdown}
        </ReactMarkdown>
      </MarkdownErrorBoundary>
    </div>
  );
}
