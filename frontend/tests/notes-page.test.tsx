/**
 * T64 笔记目录：发布顺序、标题检索 URL、分页、空态与缺摘要行为。
 * 列表不泄露正文，也不为每篇笔记请求详情。
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { NotesPage } from "../src/pages/NotesPage";

const notes = [
  {
    id: "note-new",
    title_zh: "新近笔记",
    title_en: "Recent note",
    published_at: "2026-12-01",
    summary_zh: "中文摘要。",
    summary_en: null,
  },
  {
    id: "note-old",
    title_zh: "旧笔记",
    title_en: null,
    published_at: "2026-11-01",
    summary_zh: null,
    summary_en: null,
  },
];

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function notesCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => String(call[0] as string))
    .filter((url) => url.includes("/api/notes"));
}

function mockApi(items = notes, total = items.length) {
  return vi.fn((url: string) => {
    if (url.includes("/api/notes")) {
      return Promise.resolve(jsonResponse({ items, total, page: 1, limit: 20 }));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage(initialEntries: string[] = ["/notes"], locale: "zh" | "en" = "zh") {
  localStorage.setItem("beitie.locale", locale);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <NotesPage />
          <LocationProbe />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("NotesPage", () => {
  it("renders notes in API order with dates, summaries and detail links", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("新近笔记")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /新近笔记/ })).toHaveAttribute(
      "href",
      "/notes/note-new"
    );
    expect(screen.getByText("中文摘要。")).toBeInTheDocument();
    expect(screen.getByText("2026年12月1日")).toBeInTheDocument();
    expect(screen.getByText("共 2 篇")).toBeInTheDocument();
    // 响应顺序即发布顺序；页面不重排。
    const rendered = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(rendered).toEqual(["/notes/note-new", "/notes/note-old"]);
    // 目录不为每篇笔记请求详情。
    expect(fetchMock.mock.calls.every(([url]) => !String(url).match(/\/api\/notes\/[^?]/))).toBe(
      true
    );
  });

  it("writes the title query to the URL and sends it to the API", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    await screen.findByText("新近笔记");
    await userEvent.type(screen.getByLabelText("搜索笔记"), "旧");

    await waitFor(() => {
      expect(screen.getByTestId("location").textContent).toContain("q=%E6%97%A7");
      expect(notesCalls(fetchMock).some((url) => url.includes("q=%E6%97%A7"))).toBe(true);
    });
  });

  it("restores q and page from a shared URL", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/notes?q=%E6%97%A7&page=2"]);

    await waitFor(() => {
      const calls = notesCalls(fetchMock);
      expect(calls.some((url) => url.includes("q=%E6%97%A7"))).toBe(true);
      expect(calls.some((url) => url.includes("page=2"))).toBe(true);
    });
    expect(screen.getByLabelText("搜索笔记")).toHaveValue("旧");
  });

  it("renders pagination and writes page history", async () => {
    const fetchMock = mockApi(notes, 45);
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("第 1 / 3 页")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "下一页" }));

    await waitFor(() => {
      expect(screen.getByTestId("location").textContent).toContain("page=2");
      expect(notesCalls(fetchMock).some((url) => url.includes("page=2"))).toBe(true);
    });
  });

  it("does not fall back to another language's summary", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/notes"], "en");

    expect(await screen.findByText("Recent note")).toBeInTheDocument();
    // 英文摘要为空：不显示中文摘要，也不显示空占位。
    expect(screen.queryByText("中文摘要。")).not.toBeInTheDocument();
    expect(screen.getByText("December 1, 2026")).toBeInTheDocument();
  });

  it("shows an out-of-range page state and returns to page one", async () => {
    const fetchMock = mockApi([], 45);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/notes?page=4"]);

    expect(await screen.findByText("这一页没有结果。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "回到第一页" }));
    await waitFor(() => {
      expect(screen.getByTestId("location").textContent).toBe("/notes");
    });
  });

  it("uses a search-specific empty state when q matches nothing", async () => {
    vi.stubGlobal("fetch", mockApi([], 0));
    renderPage(["/notes?q=%E6%97%A0%E5%8C%B9%E9%85%8D"]);

    expect(await screen.findByText("没有符合条件的笔记。")).toBeInTheDocument();
    expect(screen.queryByText("暂无公开笔记。")).not.toBeInTheDocument();
  });

  it("retries a failed catalogue request exactly once", async () => {
    let calls = 0;
    const fetchMock = vi.fn((url: string) => {
      if (!url.includes("/api/notes")) return Promise.reject(new Error(`unexpected ${url}`));
      calls += 1;
      if (calls === 1) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "temporary outage" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.resolve(
        jsonResponse({ items: notes, total: notes.length, page: 1, limit: 20 })
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("temporary outage");
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(await screen.findByText("新近笔记")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it("shows an empty state without pretending the request failed", async () => {
    vi.stubGlobal("fetch", mockApi([], 0));
    renderPage();

    expect(await screen.findByText("暂无公开笔记。")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
