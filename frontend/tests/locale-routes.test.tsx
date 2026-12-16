/**
 * 中英文按 URL 分版：中文无前缀、英文 /en 前缀，语言切换保留路径与查询串，
 * 旧路径在英文前缀下仍回到对应英文页面。
 */

import { Suspense } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../src/theme";
import { routes } from "../src/router";
import { localeFromPath, localePath, stripLocalePrefix, switchLocaleUrl } from "../src/lib/paths";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function emptyApi() {
  return vi.fn((url: string) => {
    if (url.includes("/api/works")) {
      return Promise.resolve(jsonResponse({ items: [], total: 0, page: 1, limit: 100 }));
    }
    if (url.includes("/api/people")) {
      return Promise.resolve(jsonResponse({ items: [], total: 0, page: 1, limit: 60 }));
    }
    if (url.includes("/api/notes")) {
      return Promise.resolve(jsonResponse({ items: [], total: 0, page: 1, limit: 20 }));
    }
    return Promise.resolve(jsonResponse([]));
  });
}

function renderAt(initialEntry: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [initialEntry] });
  render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <Suspense fallback={<div>route-loading</div>}>
          <RouterProvider router={router} />
        </Suspense>
      </ThemeProvider>
    </QueryClientProvider>
  );
  return router;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "zh-Hans";
});

describe("locale paths", () => {
  it("keeps Chinese unprefixed and adds /en for English", () => {
    expect(localeFromPath("/works")).toBe("zh");
    expect(localeFromPath("/en")).toBe("en");
    expect(localeFromPath("/en/works/cao-quan-bei")).toBe("en");
    expect(localeFromPath("/english")).toBe("zh");
    expect(stripLocalePrefix("/en/works")).toBe("/works");
    expect(stripLocalePrefix("/en")).toBe("/");
    expect(stripLocalePrefix("/works")).toBe("/works");
    expect(localePath("/", "en")).toBe("/en");
    expect(localePath("/works?q=1", "en")).toBe("/en/works?q=1");
    expect(localePath("/en/works", "en")).toBe("/en/works");
    expect(localePath("/works", "zh")).toBe("/works");
    expect(switchLocaleUrl("/en/works", "?q=stone", "#top", "zh")).toBe("/works?q=stone#top");
    expect(switchLocaleUrl("/works", "?q=stone", "#top", "en")).toBe("/en/works?q=stone#top");
  });
});

describe("localized routing", () => {
  it("renders the English site under /en with prefixed navigation", async () => {
    vi.stubGlobal("fetch", emptyApi());
    renderAt("/en/works");

    expect(await screen.findByRole("heading", { name: "Works" })).toBeInTheDocument();
    expect(screen.getByText("Between Steles")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("link", { name: "Chronology" })).toHaveAttribute(
      "href",
      "/en/chronology"
    );
    expect(screen.getByRole("link", { name: "Calligraphers" })).toHaveAttribute(
      "href",
      "/en/persons"
    );
    expect(screen.getByRole("link", { name: "Steles" })).toHaveAttribute("href", "/en");
  });

  it("keeps the Chinese site unprefixed and switches language via the URL", async () => {
    vi.stubGlobal("fetch", emptyApi());
    const router = renderAt("/works?q=%E7%9F%B3");

    expect(await screen.findByRole("heading", { name: "碑帖作品" })).toBeInTheDocument();
    expect(screen.getByText("碑帖之间")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("zh-Hans");
    expect(router.state.location.pathname + router.state.location.search).toBe(
      "/works?q=%E7%9F%B3"
    );

    await userEvent.click(screen.getByRole("button", { name: "EN" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/en/works");
      expect(router.state.location.search).toBe("?q=%E7%9F%B3");
    });
    expect(await screen.findByRole("heading", { name: "Works" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");

    await userEvent.click(screen.getByRole("button", { name: "中文" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/works");
      expect(router.state.location.search).toBe("?q=%E7%9F%B3");
    });
    expect(await screen.findByRole("heading", { name: "碑帖作品" })).toBeInTheDocument();
  });

  it("redirects legacy English paths inside the /en prefix", async () => {
    vi.stubGlobal("fetch", emptyApi());
    const router = renderAt("/en/catalogue?year=779");
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/en/chronology");
      expect(router.state.location.search).toBe("?year=779");
    });
    expect(await screen.findByRole("heading", { name: "Chronology" })).toBeInTheDocument();
  });

  it("shows the English not-found page for unknown /en paths", async () => {
    vi.stubGlobal("fetch", emptyApi());
    renderAt("/en/not-a-route");
    expect(await screen.findByRole("heading", { name: "Record not found" })).toBeInTheDocument();
  });
});
