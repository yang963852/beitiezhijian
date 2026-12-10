/**
 * 长正文 Markdown 链接映射：相对 .md → 站内路由；
 * 无路由目标的链接去掉 <a> 保留文字；代码块永不改写。
 *
 * 直接对 mdast 断言，确保实现走 AST 遍历而不是原始字符串正则。
 */

import { describe, expect, it } from "vitest";
import { unified } from "unified";
import remarkParse from "remark-parse";
import type { Parent, Root, RootContent } from "mdast";
import {
  mapMarkdownLink,
  remarkMarkdownLinks,
  type MarkdownLinkOptions,
} from "../src/lib/markdown-links";

interface CollectedLink {
  url: string;
  text: string;
}

function collectText(node: Root | RootContent): string {
  if (node.type === "text") return node.value;
  if ("children" in node) {
    return (node.children as RootContent[]).map(collectText).join("");
  }
  return "";
}

function collectLinks(parent: Parent, links: CollectedLink[] = []): CollectedLink[] {
  for (const child of parent.children) {
    if (child.type === "link") {
      links.push({ url: child.url, text: collectText(child) });
    }
    if ("children" in child) collectLinks(child as Parent, links);
  }
  return links;
}

function collectCode(parent: Parent, values: string[] = []): string[] {
  for (const child of parent.children) {
    if (child.type === "code" || child.type === "inlineCode") {
      values.push(child.value);
    } else if ("children" in child) {
      collectCode(child as Parent, values);
    }
  }
  return values;
}

function parseWithLinks(markdown: string, options: MarkdownLinkOptions = {}): Root {
  const processor = unified().use(remarkParse).use(remarkMarkdownLinks(options));
  const tree = processor.parse(markdown);
  return processor.runSync(tree) as Root;
}

describe("mapMarkdownLink", () => {
  it("maps namespaced relative .md links to frontend routes", () => {
    expect(mapMarkdownLink("../works/cao-quan-bei.md")).toBe("/works/cao-quan-bei");
    expect(mapMarkdownLink("../objects/rubbing-1.md")).toBe("/objects/rubbing-1");
    expect(mapMarkdownLink("../people/cai-xiang.md")).toBe("/persons/cai-xiang");
    expect(mapMarkdownLink("../places/p1.md")).toBe("/places/p1");
    expect(mapMarkdownLink("../notes/n1.md#section")).toBe("/notes/n1");
    expect(mapMarkdownLink("../catalogue/cao-quan-bei.md")).toBe("/works/cao-quan-bei");
  });

  it("drops hash and query when mapping", () => {
    expect(mapMarkdownLink("../works/w1.md#section")).toBe("/works/w1");
    expect(mapMarkdownLink("../works/w1.md?from=list#section")).toBe("/works/w1");
    expect(mapMarkdownLink("../objects/o1.md?x=1")).toBe("/objects/o1");
  });

  it("strips links for sources and unknown namespaces", () => {
    expect(mapMarkdownLink("../sources/s1.md#p1")).toBeNull();
    expect(mapMarkdownLink("../unknown/x1.md")).toBeNull();
    expect(mapMarkdownLink("../works/nested/deep.md")).toBeNull();
  });

  it("maps bare <id>.md to persons only in person biographies", () => {
    expect(mapMarkdownLink("cai-xiang.md", { barePersonLinks: true })).toBe("/persons/cai-xiang");
    expect(mapMarkdownLink("cai-xiang.md#life", { barePersonLinks: true })).toBe(
      "/persons/cai-xiang"
    );
    expect(mapMarkdownLink("cai-xiang.md")).toBeNull();
    expect(mapMarkdownLink("../works/w1.md")).toBe("/works/w1");
  });

  it("leaves external, fragment and root-relative links untouched", () => {
    expect(mapMarkdownLink("https://example.com/a.md")).toBe("https://example.com/a.md");
    expect(mapMarkdownLink("#section")).toBe("#section");
    expect(mapMarkdownLink("/works/w1")).toBe("/works/w1");
    expect(mapMarkdownLink("javascript:alert(1)")).toBe("javascript:alert(1)");
  });

  it("encodes IDs for route output", () => {
    expect(mapMarkdownLink("../people/蔡襄.md")).toBe(`/persons/${encodeURIComponent("蔡襄")}`);
    // 已百分号编码的 ID 不发生双重转义。
    expect(mapMarkdownLink("../works/cao%20quan.md")).toBe("/works/cao%20quan");
    expect(mapMarkdownLink("../works/a b.md")).toBe("/works/a%20b");
  });
});

describe("remarkMarkdownLinks", () => {
  it("rewrites mapped links and expands stripped links to their text", () => {
    const tree = parseWithLinks(
      "[作品](../works/w1.md#top) · [来源](../sources/s1.md#p1) · [外链](https://example.com)"
    );

    expect(collectLinks(tree)).toEqual([
      { url: "/works/w1", text: "作品" },
      { url: "https://example.com", text: "外链" },
    ]);
    expect(collectText(tree)).toContain("来源");
  });

  it("maps bare person links when enabled", () => {
    const tree = parseWithLinks("[蔡襄](cai-xiang.md)", { barePersonLinks: true });
    expect(collectLinks(tree)).toEqual([{ url: "/persons/cai-xiang", text: "蔡襄" }]);
  });

  it("rewrites definition URLs for reference links", () => {
    const tree = parseWithLinks(
      "[作品][w] [来源][s] [地点][p] [未知][x]\n\n[w]: ../works/w1.md\n[s]: ../sources/s1.md\n[p]: ../places/p1.md\n[x]: ../unknown/u1.md"
    );
    const definitions = tree.children.filter((node) => node.type === "definition");

    // 有路由目标的 definition 改写；sources/未知命名空间保留原 URL，
    // 由 safeMarkdownUrl 把引用链接退化为纯文字。
    expect(definitions.map((definition) => definition.url)).toEqual([
      "/works/w1",
      "../sources/s1.md",
      "/places/p1",
      "../unknown/u1.md",
    ]);
  });

  it("never rewrites links inside fenced or inline code", () => {
    const markdown = ["```", "[x](../works/a.md)", "```", "", "`[y](../people/b.md)`"].join("\n");
    const tree = parseWithLinks(markdown);

    expect(collectLinks(tree)).toEqual([]);
    expect(collectCode(tree)).toEqual(["[x](../works/a.md)", "[y](../people/b.md)"]);
  });
});
