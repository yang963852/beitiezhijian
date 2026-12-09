/**
 * T28 routing: legacy redirects preserve query strings with replace history,
 * unknown paths hit the wildcard 404, entity 404 differs from network failure,
 * and dynamic param names reach the correct API endpoint.
 */

import { Suspense } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { ThemeProvider } from "../src/theme";
import { routes } from "../src/router";
import { Shell } from "../src/components/layout/Shell";
import { RouteErrorView } from "../src/components/RouteErrorView";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** 列表端点返回空数组，详情端点按需覆盖。 */
function emptyApi() {
  return vi.fn((url: string) => {
    if (
      url.includes("/api/works/") ||
      url.includes("/api/objects/") ||
      url.includes("/api/places/")
    ) {
      return Promise.resolve(jsonResponse({ detail: "not found" }, 404));
    }
    if (url.includes("/api/people/")) {
      return Promise.resolve(jsonResponse({ detail: "not found" }, 404));
    }
    if (url.includes("/api/notes/")) {
      return Promise.resolve(jsonResponse({ detail: "note not found" }, 404));
    }
    if (url.includes("/api/notes")) {
      return Promise.resolve(jsonResponse({ items: [], total: 0, page: 1, limit: 20 }));
    }
    return Promise.resolve(jsonResponse([]));
  });
}

function renderAt(initialEntries: string[], initialIndex = initialEntries.length - 1) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries, initialIndex });
  render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <ThemeProvider>
          <Suspense fallback={<div>route-loading</div>}>
            <RouterProvider router={router} />
          </Suspense>
        </ThemeProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
  return router;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("legacy redirects", () => {
  it.each([
    ["/catalogue?year=779&tag=x", "/chronology", "?year=779&tag=x"],
    ["/library", "/persons", ""],
    ["/work/w1?q=%E9%A2%9C", "/works/w1", "?q=%E9%A2%9C"],
    ["/object/o1?x=1", "/objects/o1", "?x=1"],
    ["/place/p1", "/places/p1", ""],
    ["/person/p1?from=map", "/persons/p1", "?from=map"],
  ])("redirects %s to %s with search preserved", async (from, pathname, search) => {
    vi.stubGlobal("fetch", emptyApi());
    const router = renderAt([from]);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(pathname);
      expect(router.state.location.search).toBe(search);
    });
  });

  it("uses replace so back skips the old path", async () => {
    vi.stubGlobal("fetch", emptyApi());
    const router = renderAt(["/works", "/work/w1?q=x"], 1);

    await waitFor(() => expect(router.state.location.pathname).toBe("/works/w1"));
    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/works"));
  });
});

describe("route resource failure", () => {
  it("declares a localized root errorElement and renders it on a render failure", async () => {
    expect(routes[0]?.errorElement).toBeTruthy();
    vi.spyOn(console, "error").mockImplementation(() => {});

    function Boom(): never {
      throw new Error("chunk failed to load");
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: <Shell />,
          errorElement: <RouteErrorView />,
          children: [{ index: true, element: <Boom /> }],
        },
      ],
      { initialEntries: ["/"] }
    );
    render(
      <QueryClientProvider client={queryClient}>
        <LocaleProvider>
          <ThemeProvider>
            <Suspense fallback={<div>route-loading</div>}>
              <RouterProvider router={router} />
            </Suspense>
          </ThemeProvider>
        </LocaleProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByRole("heading", { name: "页面资源未能载入" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新加载" })).toBeInTheDocument();
  });
});

describe("not found states", () => {
  it("renders the wildcard 404 for an unknown path", async () => {
    vi.stubGlobal("fetch", emptyApi());
    renderAt(["/does-not-exist"]);

    expect(await screen.findByText("未找到该记录")).toBeInTheDocument();
  });

  it("renders an in-page entity 404 with an exit link and no retry", async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/works/missing")) {
        return Promise.resolve(jsonResponse({ detail: "work missing not found" }, 404));
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAt(["/works/missing"]);

    expect(await screen.findByRole("heading", { name: "未找到该记录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "作品列表" })).toHaveAttribute("href", "/works");
    expect(screen.queryByRole("button", { name: "重新加载" })).not.toBeInTheDocument();
  });

  it("renders a retryable error for a network/5xx failure", async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/works/broken")) {
        return Promise.resolve(jsonResponse({ detail: "gateway failure" }, 502));
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAt(["/works/broken"]);

    expect(await screen.findByRole("alert")).toHaveTextContent("gateway failure");
    expect(screen.getByRole("button", { name: "重新加载" })).toBeInTheDocument();
  });
});

describe("dynamic param names", () => {
  it.each([
    ["/works/w1", "/api/works/w1"],
    ["/objects/o1", "/api/objects/o1"],
    ["/places/p1", "/api/places/p1"],
    ["/persons/p1", "/api/people/p1"],
  ])("route %s calls %s", async (path, endpoint) => {
    const fetchMock = emptyApi();
    vi.stubGlobal("fetch", fetchMock);
    renderAt([path]);

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0] as string));
      expect(calls.some((u) => u.includes(endpoint))).toBe(true);
    });
  });
});

describe("notes column", () => {
  it("renders the public catalogue and its empty state for /notes", async () => {
    vi.stubGlobal("fetch", emptyApi());
    renderAt(["/notes"]);

    expect(await screen.findByText("暂无公开笔记。")).toBeInTheDocument();
    const mapLinks = screen.getAllByRole("link", { name: "访碑" });
    expect(mapLinks.some((link) => link.getAttribute("href") === "/")).toBe(true);
  });

  it("renders the entity 404 for a missing or unpublished /notes/:noteId", async () => {
    vi.stubGlobal("fetch", emptyApi());
    renderAt(["/notes/n1"]);

    expect(await screen.findByRole("heading", { name: "未找到该记录" })).toBeInTheDocument();
    const noteLinks = screen.getAllByRole("link", { name: "笔记" });
    expect(noteLinks.some((link) => link.getAttribute("href") === "/notes")).toBe(true);
  });
});
