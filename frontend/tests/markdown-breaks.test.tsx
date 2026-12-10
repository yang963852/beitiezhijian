/**
 * 精确换行标签例外：仅 `<br>` / `<br/>` / `<br />` 转成真实换行；
 * 其他原始 HTML 继续被 skipHtml 丢弃；代码块中的标签保持字面量。
 */

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownNote } from "../src/components/MarkdownNote";
import { MarkdownProse } from "../src/components/MarkdownProse";

describe("Markdown line breaks", () => {
  it("renders exact <br>, <br/> and <br /> tags as real line breaks", () => {
    const { container } = render(
      <MarkdownProse markdown={"第一句<br>第二句<br/>第三句<br />第四句"} lang="zh-Hans" />
    );

    const paragraph = container.querySelector("p");
    expect(paragraph).not.toBeNull();
    expect(paragraph?.querySelectorAll("br")).toHaveLength(3);
    // <br> 自身没有文字；去掉换行带来的空白后原文应完整保留。
    expect(paragraph?.textContent?.replace(/\s+/g, "")).toBe("第一句第二句第三句第四句");
  });

  it("applies the exception to notes as well as prose", () => {
    const { container } = render(<MarkdownNote markdown={"上句<br>下句"} lang="zh-Hans" />);

    expect(container.querySelectorAll("br")).toHaveLength(1);
    expect(container.querySelector("p")?.textContent?.replace(/\s+/g, "")).toBe("上句下句");
  });

  it("still discards script and other raw HTML", () => {
    const { container } = render(
      <MarkdownProse
        markdown={'<script>alert(1)</script>\n\n前句<br class="x">后句'}
        lang="zh-Hans"
      />
    );

    expect(container.querySelector("script")).toBeNull();
    // 带属性的 <br> 不是精确换行标签，仍按原始 HTML 丢弃。
    expect(container.querySelectorAll("br")).toHaveLength(0);
    expect(container).toHaveTextContent("前句后句");
  });

  it("converts a standalone <br> block without failing to render", () => {
    const { container } = render(<MarkdownProse markdown={"<br>\n\n后句"} lang="zh-Hans" />);

    expect(container.querySelectorAll("br")).toHaveLength(1);
    expect(container).toHaveTextContent("后句");
  });

  it("keeps <br> inside fenced code as literal text", () => {
    const { container } = render(
      <MarkdownProse markdown={"```\n第一句<br>第二句\n```"} lang="zh-Hans" />
    );

    expect(container.querySelector("br")).toBeNull();
    expect(container.querySelector("code")).toHaveTextContent("第一句<br>第二句");
  });
});
