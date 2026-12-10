/**
 * 共享的安全 Markdown 渲染内核。
 *
 * 笔记（MarkdownNote）与长正文（MarkdownProse）共用同一套安全边界：
 * - 不启用 rehype-raw；skipHtml 丢弃原始 HTML，脚本/iframe/form/svg 不进入 DOM；
 * - 链接只允许 http/https、同源根相对路径与页内 #fragment；
 * - 图片只允许 https 与同源根相对路径（同源 http 仅用于本地开发）；
 * - 外链统一加 target=_blank + rel=noopener noreferrer，作者不能注入；
 * - 渲染异常回退为转义纯文本。
 *
 * 差异由调用方通过 components / remarkPlugins / blockImages 注入：
 * - MarkdownNote：标题固定降一级，保留图片能力；
 * - MarkdownProse：标题按文档映射到 h3–h6，屏蔽图片（媒体审批策略）。
 */

import { Component, useMemo, type ReactNode } from "react";
import ReactMarkdown, { type Components, type Options, type UrlTransform } from "react-markdown";
import { remarkMarkdownBreaks } from "../lib/markdown-breaks";
import { safeMarkdownUrl } from "../lib/markdown";

const markdownUrlTransform: UrlTransform = (url, key) =>
  safeMarkdownUrl(url, key === "src" ? "image" : "link") ?? "";

/** 链接渲染：协议白名单 + 外链标记；被拒绝的地址退化为纯文字。 */
const MarkdownAnchor: NonNullable<Components["a"]> = ({ href, children }) => {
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
};

/** 笔记图片：安全地址才生成请求，统一 lazy/async 与响应式宽度。 */
const MarkdownImage: NonNullable<Components["img"]> = ({ src, alt, title }) => {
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
};

/** 长正文不渲染图片：只保留 alt 文字，遵守媒体审批策略。 */
const MarkdownBlockedImage: NonNullable<Components["img"]> = ({ alt }) =>
  alt ? <span className="note-markdown__blocked-image">{alt}</span> : null;

const safeComponents: Components = { a: MarkdownAnchor, img: MarkdownImage };
const proseComponents: Components = { a: MarkdownAnchor, img: MarkdownBlockedImage };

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

export interface MarkdownContentProps {
  markdown: string;
  lang: "zh-Hans" | "en";
  /** 外层容器类名；排版样式由 `.note-markdown` 提供。 */
  className: string;
  /** 覆盖/补充默认渲染器（如笔记页的标题降级）。 */
  components?: Components;
  /** remark 插件，在安全渲染前改写 AST（如长正文的链接/标题映射）。 */
  remarkPlugins?: Options["remarkPlugins"];
  /** 长正文禁止图片：仅以 alt 文字呈现。 */
  blockImages?: boolean;
}

export function MarkdownContent({
  markdown,
  lang,
  className,
  components,
  remarkPlugins,
  blockImages = false,
}: MarkdownContentProps) {
  const mergedComponents = useMemo<Components>(
    () => ({ ...(blockImages ? proseComponents : safeComponents), ...components }),
    [blockImages, components]
  );
  // 精确 <br> 例外先于调用方插件执行，其余 remark 行为不变。
  const mergedRemarkPlugins = useMemo<Options["remarkPlugins"]>(
    () => [remarkMarkdownBreaks, ...(remarkPlugins ?? [])],
    [remarkPlugins]
  );

  return (
    <div className={className} lang={lang}>
      {/* key 使正文变化时重建边界，避免上一篇的渲染失败锁死后续文章。 */}
      <MarkdownErrorBoundary key={`${lang}:${markdown}`} markdown={markdown}>
        <ReactMarkdown
          skipHtml
          urlTransform={markdownUrlTransform}
          components={mergedComponents}
          remarkPlugins={mergedRemarkPlugins}
        >
          {markdown}
        </ReactMarkdown>
      </MarkdownErrorBoundary>
    </div>
  );
}
