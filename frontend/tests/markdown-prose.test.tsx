/**
 * MarkdownProse：长正文安全渲染、相对链接映射、标题 h3–h6 映射、
 * 图片屏蔽与 raw HTML 丢弃。
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownProse } from "../src/components/MarkdownProse";

describe("MarkdownProse", () => {
  it("maps the smallest document heading to h3 and the next to h4", () => {
    render(<MarkdownProse markdown={"### 历史背景\n\n正文。\n\n#### 细节"} lang="zh-Hans" />);

    const first = screen.getByRole("heading", { level: 3, name: "历史背景" });
    expect(first).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "细节" })).toBeInTheDocument();
    // 语言属性保留在外层正文容器上。
    expect(first.closest(".markdown-prose")).toHaveAttribute("lang", "zh-Hans");
    expect(screen.queryByText(/###/)).not.toBeInTheDocument();
  });

  it("avoids an h2→h4 skip when the document only uses h4", () => {
    render(<MarkdownProse markdown={"#### 仅四级标题"} lang="zh-Hans" />);
    expect(screen.getByRole("heading", { level: 3, name: "仅四级标题" })).toBeInTheDocument();
  });

  it("maps non-contiguous heading levels without leaving a skip", () => {
    render(<MarkdownProse markdown={"### 第一节\n\n##### 细目"} lang="zh-Hans" />);

    expect(screen.getByRole("heading", { level: 3, name: "第一节" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "细目" })).toBeInTheDocument();
  });

  it("clamps mapped heading levels at h6", () => {
    render(
      <MarkdownProse
        markdown={"## 甲\n\n### 乙\n\n#### 丙\n\n##### 丁\n\n###### 戊"}
        lang="zh-Hans"
      />
    );

    expect(screen.getByRole("heading", { level: 3, name: "甲" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "乙" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 5, name: "丙" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 6, name: "丁" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 6, name: "戊" })).toBeInTheDocument();
  });

  it("maps relative .md links to frontend routes", () => {
    render(
      <MarkdownProse
        markdown={
          "[作品](../works/w1.md#top) [实物](../objects/o1.md) [书家](../people/p1.md) [图录](../catalogue/c1.md) [地点](../places/p1.md) [笔记](../notes/n1.md)"
        }
        lang="zh-Hans"
      />
    );

    expect(screen.getByRole("link", { name: "作品" })).toHaveAttribute("href", "/works/w1");
    expect(screen.getByRole("link", { name: "实物" })).toHaveAttribute("href", "/objects/o1");
    expect(screen.getByRole("link", { name: "书家" })).toHaveAttribute("href", "/persons/p1");
    expect(screen.getByRole("link", { name: "图录" })).toHaveAttribute("href", "/works/c1");
    expect(screen.getByRole("link", { name: "地点" })).toHaveAttribute("href", "/places/p1");
    expect(screen.getByRole("link", { name: "笔记" })).toHaveAttribute("href", "/notes/n1");
  });

  it("maps reference-style link definitions to frontend routes", () => {
    render(<MarkdownProse markdown={"[作品][w]\n\n[w]: ../works/w1.md"} lang="zh-Hans" />);

    expect(screen.getByRole("link", { name: "作品" })).toHaveAttribute("href", "/works/w1");
  });

  it("strips source links to plain text", () => {
    render(<MarkdownProse markdown={"[文献](../sources/s1.md#p1)"} lang="zh-Hans" />);

    expect(screen.getByText("文献")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "文献" })).not.toBeInTheDocument();
  });

  it("degrades source reference links to plain text", () => {
    render(<MarkdownProse markdown={"[文献][s]\n\n[s]: ../sources/s1.md"} lang="zh-Hans" />);

    expect(screen.getByText("文献")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "文献" })).not.toBeInTheDocument();
  });

  it("maps bare person links only in biography mode", () => {
    const { unmount } = render(
      <MarkdownProse markdown={"[蔡襄](cai-xiang.md)"} lang="zh-Hans" barePersonLinks />
    );
    expect(screen.getByRole("link", { name: "蔡襄" })).toHaveAttribute(
      "href",
      "/persons/cai-xiang"
    );
    unmount();

    render(<MarkdownProse markdown={"[蔡襄](cai-xiang.md)"} lang="zh-Hans" />);
    expect(screen.getByText("蔡襄")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "蔡襄" })).not.toBeInTheDocument();
  });

  it("marks external links with target and rel", () => {
    render(<MarkdownProse markdown={"[外部资料](https://example.com/a)"} lang="zh-Hans" />);

    const link = screen.getByRole("link", { name: "外部资料" });
    expect(link).toHaveAttribute("href", "https://example.com/a");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("rejects javascript links and raw HTML", () => {
    const { container } = render(
      <MarkdownProse
        markdown={"<script>alert(1)</script>\n\n[危险](javascript:alert(1))"}
        lang="zh-Hans"
      />
    );

    expect(screen.getByText("危险")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "危险" })).not.toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });

  it("blocks images and keeps the alt text as a non-image fallback", () => {
    const { container } = render(
      <MarkdownProse markdown={"![拓片](https://example.com/a.png)"} lang="zh-Hans" />
    );

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("拓片")).toBeInTheDocument();
    expect(container.querySelector(".note-markdown__blocked-image")).toBeInTheDocument();
  });

  it("renders the muted variant for the secondary language", () => {
    const { container } = render(
      <MarkdownProse markdown={"Secondary biography."} lang="en" muted />
    );

    const prose = container.querySelector(".markdown-prose");
    expect(prose).toHaveClass("markdown-prose--muted");
    expect(prose).toHaveAttribute("lang", "en");
  });

  it("does not rewrite links inside code blocks", () => {
    const { container } = render(
      <MarkdownProse markdown={"```\n[x](../works/a.md)\n```"} lang="zh-Hans" />
    );

    expect(container.querySelector("code")).toHaveTextContent("[x](../works/a.md)");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
