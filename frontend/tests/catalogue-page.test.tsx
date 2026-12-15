/**
 * CataloguePage（T51）：服务端排序/连续阅读、年份定位窗口、待考分组与 URL 恢复。
 */

import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { ThemeProvider } from "../src/theme";
import { CataloguePage } from "../src/pages/CataloguePage";

const dynasties = [
  { id: "tang", zh: "唐", en: "Tang", start_year: 618, end_year: 907, sort_order: 1 },
  { id: "han", zh: "汉", en: "Han", start_year: -202, end_year: 220, sort_order: 0 },
];

function work(
  id: string,
  dynasty_id: string,
  title: string,
  chronology: Record<string, unknown>,
  composition_date: Record<string, unknown> = {}
) {
  return {
    id,
    title_zh: title,
    title_en: null,
    study_category: "bei",
    dynasty_id,
    dynasty_qualifier: null,
    composition_date,
    chronology,
    script: "楷书",
    object_count: 0,
    surviving_object_count: 0,
    collections: [],
  };
}

const numericTang = work("tang-1", "tang", "九成宫醴泉铭", {
  kind: "certain",
  start_year: 632,
  end_year: 632,
});
const pendingTang = work("tang-2", "tang", "待考唐碑", {
  kind: "unknown",
  start_year: null,
  end_year: null,
});
const numericHan = work(
  "han-1",
  "han",
  "曹全碑",
  { kind: "certain", start_year: 185, end_year: 185 },
  { certainty: "certain", year: 185, raw: "东汉中平二年" }
);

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

function locationSearch(): string {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return index === -1 ? "" : text.slice(index + 1);
}

function param(name: string): string | null {
  return new URLSearchParams(locationSearch()).get(name);
}

function mockApi(items: unknown[] = [numericTang, pendingTang, numericHan], total?: number) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/works")) {
      const search = new URL(url, "http://local").searchParams;
      const page = Number(search.get("page") ?? "1");
      if (page > 1) {
        return Promise.resolve(
          jsonResponse({ items: [], total: total ?? items.length, page, limit: 100 })
        );
      }
      return Promise.resolve(
        jsonResponse({ items, total: total ?? items.length, page, limit: 100 })
      );
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function workCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => String(call[0] as string))
    .filter((url) => url.includes("/api/works"));
}

function renderPage(initialEntries: string[] = ["/chronology"], extra?: ReactNode) {
  localStorage.setItem("beitie.locale", "zh");
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <ThemeProvider>
          <MemoryRouter initialEntries={initialEntries}>
            <CataloguePage />
            <LocationProbe />
            {extra}
          </MemoryRouter>
        </ThemeProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("CataloguePage", () => {
  it("uses the year when a shared work fragment has broken percent encoding", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?year=185#work-%E4%B8"]);
    await waitFor(() => expect(screen.getByText("曹全碑").closest("li")).toHaveFocus());
  });

  it("keeps the work fragment while cleaning an invalid list parameter", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?page=0&tag=x#work-han-1"]);
    await waitFor(() => expect(screen.getByText("曹全碑").closest("li")).toHaveFocus());
    expect(param("page")).toBeNull();
    expect(param("tag")).toBe("x");
  });

  it("groups server-ordered works by dynasty and keeps pending items separate", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(screen.getByText("曹全碑")).toBeInTheDocument();
    // 同一朝代内数值年代在前，待考组在后。
    const tangGroup = screen.getByRole("group", { name: "唐" });
    expect(tangGroup).toHaveTextContent("九成宫醴泉铭");
    expect(tangGroup).toHaveTextContent("年代待考 / 仅朝代");
    expect(tangGroup).toHaveTextContent("待考唐碑");
    expect(screen.getByRole("group", { name: "汉" })).toHaveTextContent("曹全碑");
    expect(screen.getByText("共 3 件")).toBeInTheDocument();
  });

  it("requests the largest supported batch", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    await screen.findByText("九成宫醴泉铭");
    const last = workCalls(fetchMock).at(-1) ?? "";
    expect(last).toContain("page=1");
    expect(last).toContain("limit=500");
  });

  it("does not infer a surviving original stele from object counts", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi([
        {
          ...numericTang,
          object_count: 2,
          surviving_object_count: 1,
          collections: [],
        },
      ])
    );
    renderPage();

    await screen.findByText("九成宫醴泉铭");
    expect(screen.queryByText("石")).not.toBeInTheDocument();
    expect(screen.queryByText("存世原石")).not.toBeInTheDocument();
    // 中性统计仍可见。
    expect(screen.getByText(/现存 1\/2/)).toBeInTheDocument();
  });

  it("converts a year link into the T50 window without sending year to the API", async () => {
    const fetchMock = mockApi([numericTang], 1);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/chronology?year=779"]);

    expect(await screen.findByText("已定位到 779 年，显示前后 25 年")).toBeInTheDocument();
    await waitFor(() => {
      const last = workCalls(fetchMock).at(-1) ?? "";
      expect(last).toContain("year_start=754");
      expect(last).toContain("year_end=804");
      expect(last).not.toContain("year=779");
    });
  });

  it("clears the year focus and returns to the full chronology", async () => {
    const fetchMock = mockApi([numericTang], 1);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/chronology?year=779"]);

    await screen.findByText("已定位到 779 年，显示前后 25 年");
    await userEvent.click(screen.getByRole("button", { name: "查看全部年代" }));

    await waitFor(() => {
      expect(param("year")).toBeNull();
      const last = workCalls(fetchMock).at(-1) ?? "";
      expect(last).not.toContain("year_start=");
      expect(last).not.toContain("year_end=");
    });
  });

  it("shows a window-specific empty state when a year has no works", async () => {
    vi.stubGlobal("fetch", mockApi([], 0));
    renderPage(["/chronology?year=5000"]);

    expect(await screen.findByText("没有符合条件的作品。")).toBeInTheDocument();
    expect(screen.getByText("年份：5000")).toBeInTheDocument();
  });

  it("ignores obsolete page numbers and preserves a work anchor", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/chronology?page=99#work-han-1"]);
    await waitFor(() => expect(screen.getByText("曹全碑").closest("li")).toHaveFocus());
    expect(workCalls(fetchMock)[0]).toContain("page=1");
  });

  it("waits for data and focuses the work whose interval contains the year", async () => {
    const rangeWork = work(
      "tang-range",
      "tang",
      "区间作品",
      { kind: "range", start_year: 700, end_year: 750 },
      { certainty: "range", range_start: 700, range_end: 750 }
    );
    const pointWork = work("tang-point", "tang", "同年作品", {
      kind: "certain",
      start_year: 740,
      end_year: 740,
    });
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    vi.stubGlobal("fetch", mockApi([rangeWork, pointWork], 2));

    renderPage(["/chronology?year=730"]);

    const focused = (await screen.findByText("区间作品")).closest("li");
    expect(focused).not.toBeNull();
    await waitFor(() => expect(focused).toHaveFocus());
    expect(focused).toHaveAttribute("aria-current", "location");
    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
    expect(screen.getByText("同年作品").closest("li")).not.toHaveAttribute("aria-current");

    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("focuses the work id from the URL hash before the year fallback", async () => {
    const rangeWork = work(
      "tang-range",
      "tang",
      "区间作品",
      { kind: "range", start_year: 700, end_year: 750 },
      { certainty: "range", range_start: 700, range_end: 750 }
    );
    const pointWork = work("tang-point", "tang", "同年作品", {
      kind: "certain",
      start_year: 740,
      end_year: 740,
    });
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    vi.stubGlobal("fetch", mockApi([rangeWork, pointWork], 2));

    renderPage(["/chronology?year=740#work-tang-point"]);

    const focused = (await screen.findByText("同年作品")).closest("li");
    expect(focused).not.toBeNull();
    await waitFor(() => expect(focused).toHaveFocus());
    expect(focused).toHaveAttribute("aria-current", "location");
    expect(screen.getByText("区间作品").closest("li")).not.toHaveAttribute("aria-current");

    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("focuses a pending work from its detail link without inventing a year", async () => {
    vi.stubGlobal("fetch", mockApi([pendingTang]));
    renderPage(["/chronology?dynasty=tang#work-tang-2"]);
    const pending = (await screen.findByText("待考唐碑")).closest("li");
    await waitFor(() => expect(pending).toHaveFocus());
    expect(screen.getByText("待考")).toBeInTheDocument();
    expect(pending).not.toHaveTextContent("618");
    expect(screen.getByText("618–907")).toBeInTheDocument();
  });

  it("tells the reader when the requested year is missing from the results", async () => {
    const pointWork = work("tang-point", "tang", "同年作品", {
      kind: "certain",
      start_year: 740,
      end_year: 740,
    });
    vi.stubGlobal("fetch", mockApi([pointWork], 1));

    renderPage(["/chronology?year=730"]);

    expect(await screen.findByText(/未找到 730 年的作品/)).toBeInTheDocument();
  });

  it("drops a non-positive year from the URL", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?year=0&dynasty=tang"]);

    await waitFor(() => {
      expect(param("year")).toBeNull();
      expect(param("dynasty")).toBe("tang");
    });
  });

  it("jumps within the current page without replacing the search or stealing focus for a year", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/chronology?q=碑&year=632"]);
    const link = await screen.findByRole("link", { name: "汉" });
    expect(link.getAttribute("href")).toContain("#chronology-han");
    await userEvent.click(link);
    await waitFor(() => expect(screen.getByRole("group", { name: "汉" })).toHaveFocus());
    await waitFor(() => expect(link).toHaveAttribute("aria-current", "location"));
    expect(param("q")).toBe("碑");
    expect(param("year")).toBe("632");
  });

  it("filters by dynasty and resets the page", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/chronology?page=2"]);

    await screen.findByRole("option", { name: "唐" });
    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");

    await waitFor(() => {
      expect(param("dynasty")).toBe("tang");
      expect(param("page")).toBeNull();
      const last = workCalls(fetchMock).at(-1) ?? "";
      expect(last).toContain("dynasty=tang");
      expect(last).toContain("page=1");
    });
  });

  it("joins batches within a dynasty and focuses a later work without pagination", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/api/dynasties")) return jsonResponse(dynasties);
      const page = Number(new URL(url, "http://local").searchParams.get("page"));
      return jsonResponse({
        items: [[numericHan], [numericTang], [pendingTang]][page - 1],
        total: 3,
        page,
        limit: 1,
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/chronology#work-tang-2"]);
    await waitFor(() => expect(screen.getByText("待考唐碑").closest("li")).toHaveFocus());
    expect(screen.getByRole("group", { name: "唐" })).toHaveTextContent("2 件");
    expect(screen.getByText("曹全碑")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "下一页" })).toBeNull();
    expect(workCalls(fetchMock)).toHaveLength(3);
  });

  it("retries a failed work request exactly once", async () => {
    let workCallsCount = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
      if (url.includes("/api/works")) {
        workCallsCount += 1;
        if (workCallsCount === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ detail: "temporary outage" }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            })
          );
        }
        return Promise.resolve(
          jsonResponse({
            items: [numericTang],
            total: 1,
            page: 1,
            limit: 100,
          })
        );
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("temporary outage");
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(workCallsCount).toBe(2);
  });
});
