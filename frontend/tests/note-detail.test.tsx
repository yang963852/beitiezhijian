/**
 * T65 笔记阅读页：Markdown 排版、缺译/空正文回退、统一 404，
 * 以及 T17 §5.7 的 XSS / 危险链接向量。
 */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { NoteDetailPage } from "../src/pages/NoteDetailPage";
import { safeMarkdownUrl } from "../src/lib/markdown";

const markdown = [
  "# 一级标题",
  "",
  "普通**强调**段落。",
  "",
  "- 第一项",
  "- 第二项",
  "",
  "> 引用",
  "",
  "[站内](/works/w1) · [外链](https://example.com) · [坏链](javascript:alert(1))",
  "",
  "![安全图](https://example.com/a.png)",
  "![坏图](javascript:alert(1))",
  "![](https://example.com/no-alt.png)",
  "",
  "`行内代码`",
  "",
  "```",
  "code block",
  "```",
].join("\n");

const noteDetail = {
  id: "note-example",
  title_zh: "示例笔记",
  title_en: "Example note",
  published_at: "2026-12-01",
  zh: markdown,
  en: null,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(detail: unknown = noteDetail, status = 200) {
  return vi.fn((url: string) => {
    if (url.includes("/api/notes/note-example")) {
      return Promise.resolve(jsonResponse(detail, status));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage(locale: "zh" | "en" = "zh", initialEntry = "/notes/note-example") {
  localStorage.setItem("beitie.locale", locale);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/notes/:noteId" element={<NoteDetailPage />} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("safeMarkdownUrl", () => {
  it("allows http/https links, root-relative paths and fragments", () => {
    expect(safeMarkdownUrl("https://example.com/a", "link")).toBe("https://example.com/a");
    expect(safeMarkdownUrl("http://example.com/a", "link")).toBe("http://example.com/a");
    expect(safeMarkdownUrl("/works/w1", "link")).toBe("/works/w1");
    expect(safeMarkdownUrl("#section", "link")).toBe("#section");
  });

  it("rejects dangerous protocols and protocol-relative URLs", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD4=",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "blob:https://example.com/x",
      "mailto:a@example.com",
      "tel:+100",
      "//evil.example/a",
      "/\\evil.example/a",
    ]) {
      expect(safeMarkdownUrl(url, "link")).toBeNull();
    }
  });

  it("allows https images and same-origin development http images only", () => {
    expect(safeMarkdownUrl("https://example.com/a.png", "image")).toBe("https://example.com/a.png");
    expect(safeMarkdownUrl("/assets/a.png", "image")).toBe("/assets/a.png");
    expect(safeMarkdownUrl("http://evil.example/a.png", "image")).toBeNull();
    expect(safeMarkdownUrl("#fragment", "image")).toBeNull();
  });
});

describe("NoteDetailPage", () => {
  it("links each rendered heading, including repeated and linked titles, without copying markup", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi({
        ...noteDetail,
        zh: "# 作者\n\n## [甲帖](/works/a)\n\n> ## 引文\n\n~~~\n## 代码\n~~~\n\n## **甲帖**",
      })
    );
    renderPage("zh", "/notes/note-example#note-section-3");
    const nav = await screen.findByRole("navigation", { name: "目录" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(["作者", "甲帖", "甲帖"]);
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/notes/note-example#note-section-1",
      "/notes/note-example#note-section-2",
      "/notes/note-example#note-section-3",
    ]);
    const titles = screen.getAllByRole("heading", { name: "甲帖" });
    expect(titles[1]).toHaveFocus();
    expect(within(titles[0]).getByRole("link")).toHaveAttribute("href", "/works/a");
    links[1].focus();
    await userEvent.keyboard("{Enter}");
    expect(titles[0]).toHaveFocus();
    await userEvent.click(screen.getByRole("link", { name: "目录" }));
    expect(nav).toHaveFocus();
    expect(screen.getByRole("link", { name: "返回笔记" })).toHaveAttribute("href", "/notes");
  });

  it("keeps the English return link on direct entry and omits a redundant contents list", async () => {
    vi.stubGlobal("fetch", mockApi({ ...noteDetail, en: "# Only section" }));
    renderPage("en");
    expect(await screen.findByRole("link", { name: "Back to notes" })).toHaveAttribute(
      "href",
      "/en/notes"
    );
    expect(screen.queryByRole("navigation", { name: "Contents" })).not.toBeInTheDocument();
  });

  it("renders Markdown elements, date and safe links", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    // 正文标题降为 h2，避免与页面 h1 形成两个顶级标题。
    expect(await screen.findByRole("heading", { name: "一级标题", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "示例笔记" })).toBeInTheDocument();
    expect(screen.getByText("2026年12月1日")).toBeInTheDocument();
    expect(screen.getByText("第一项")).toBeInTheDocument();
    expect(screen.getByText("引用")).toBeInTheDocument();
    expect(screen.getByText("行内代码")).toBeInTheDocument();
    expect(screen.getByText("code block")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "站内" })).toHaveAttribute("href", "/works/w1");
    expect(screen.getByRole("link", { name: "站内" })).not.toHaveAttribute("target");
    const external = screen.getByRole("link", { name: "外链" });
    expect(external).toHaveAttribute("href", "https://example.com");
    expect(external).toHaveAttribute("target", "_blank");
    expect(external).toHaveAttribute("rel", "noopener noreferrer");
    expect(external).toHaveTextContent("↗");
    // javascript: 链接不渲染为可点击元素。
    expect(screen.queryByRole("link", { name: "坏链" })).not.toBeInTheDocument();
    expect(screen.getByText("坏链")).toBeInTheDocument();
  });

  it("loads safe images lazily and refuses dangerous image sources", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const safeImage = await screen.findByRole("img", { name: "安全图" });
    expect(safeImage).toHaveAttribute("src", "https://example.com/a.png");
    expect(safeImage).toHaveAttribute("loading", "lazy");
    expect(safeImage).toHaveAttribute("decoding", "async");
    expect(safeImage).toHaveAttribute("referrerpolicy", "no-referrer");

    const noAlt = document.querySelector('img[alt=""]');
    expect(noAlt).toHaveAttribute("src", "https://example.com/no-alt.png");
    // javascript: 图片被拒绝，不生成 img 请求。
    expect(document.querySelectorAll("img")).toHaveLength(2);
    expect(screen.getByText("坏图")).toBeInTheDocument();
  });

  it("renders long links and wide images without hard-coded dimensions", async () => {
    const longUrl = `https://example.com/${"a".repeat(500)}`;
    vi.stubGlobal(
      "fetch",
      mockApi({
        ...noteDetail,
        zh: `[长链接](${longUrl})\n\n![宽图](https://example.com/wide.png)`,
      })
    );
    renderPage();

    const link = await screen.findByRole("link", { name: "长链接" });
    expect(link).toHaveAttribute("href", longUrl);
    const image = screen.getByRole("img", { name: "宽图" });
    expect(image).not.toHaveAttribute("width");
    expect(image).not.toHaveAttribute("height");
    // 横向溢出由 .note-markdown 的 overflow-wrap 与 img max-width 规则处理；
    // 真实窄屏仍需浏览器验收（证据文档列为未验证）。
    expect(document.querySelector(".note-markdown")).toBeInTheDocument();
  });

  it("drops raw HTML and other XSS vectors", async () => {
    const malicious = [
      "<script>alert(1)</script>",
      "<img src=x onerror=alert(1)>",
      '<iframe src="https://example.com"></iframe>',
      "<svg onload=alert(1)></svg>",
      '<form action="/x"><input></form>',
      "[危险](javascript:alert(1))",
      "[数据](data:text/html;base64,PHNjcmlwdD4=)",
      "![坏图](javascript:alert(1))",
      "![外部http](http://evil.example/a.png)",
    ].join("\n\n");
    vi.stubGlobal("fetch", mockApi({ ...noteDetail, zh: malicious, en: null }));
    renderPage();

    expect(await screen.findByText("危险")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.querySelector("svg")).toBeNull();
    expect(document.querySelector("form")).toBeNull();
    expect(document.querySelector("img[onerror]")).toBeNull();
    const hrefs = Array.from(document.querySelectorAll("a")).map((link) =>
      link.getAttribute("href")
    );
    expect(hrefs.some((href) => href?.startsWith("javascript:"))).toBe(false);
    expect(hrefs.some((href) => href?.startsWith("data:"))).toBe(false);
    // 外部 http 图片不生成请求；危险图片保留可读 alt。
    expect(screen.queryByRole("img", { name: "外部http" })).not.toBeInTheDocument();
    expect(screen.getByText("外部http")).toBeInTheDocument();
  });

  it("marks a missing English body instead of showing the Chinese body", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage("en");

    expect(await screen.findByRole("heading", { name: "Example note" })).toBeInTheDocument();
    expect(screen.getByText("English translation unavailable")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "一级标题" })).not.toBeInTheDocument();
  });

  it("marks a missing Chinese body when only English exists", async () => {
    vi.stubGlobal("fetch", mockApi({ ...noteDetail, zh: null, en: "## Heading\n\nEnglish body" }));
    renderPage("zh");

    expect(await screen.findByRole("heading", { name: "Heading" })).toBeInTheDocument();
    expect(screen.getByText("暂无中文正文")).toBeInTheDocument();
  });

  it("distinguishes an empty body from a missing translation", async () => {
    vi.stubGlobal("fetch", mockApi({ ...noteDetail, zh: null, en: null }));
    renderPage();

    expect(await screen.findByText("暂无正文。")).toBeInTheDocument();
    expect(screen.queryByText("暂无英文译文")).not.toBeInTheDocument();
    expect(screen.queryByText("暂无中文正文")).not.toBeInTheDocument();
  });

  it("renders the entity 404 without a retry button", async () => {
    vi.stubGlobal("fetch", mockApi({ detail: "note not found" }, 404));
    renderPage();

    expect(await screen.findByRole("heading", { name: "未找到该记录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "笔记" })).toHaveAttribute("href", "/notes");
    expect(screen.queryByRole("button", { name: "重新加载" })).not.toBeInTheDocument();
  });

  it("retries a network failure", async () => {
    let calls = 0;
    const fetchMock = vi.fn((url: string) => {
      if (!url.includes("/api/notes/note-example")) {
        return Promise.reject(new Error(`unexpected ${url}`));
      }
      calls += 1;
      if (calls === 1) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "temporary outage" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.resolve(jsonResponse(noteDetail));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("temporary outage");
    screen.getByRole("button", { name: "重新加载" }).click();
    expect(await screen.findByRole("heading", { name: "示例笔记" })).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});
