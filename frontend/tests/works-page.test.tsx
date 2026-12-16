/**
 * WorksPage: shareable URL filters, normalized params and history semantics.
 */

import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { WorksPage } from "../src/pages/WorksPage";
import { usePlaceFilter, useSelectedPlace } from "../src/lib/url-params";

const dynasties = [
  { id: "tang", zh: "唐", en: "Tang", start_year: 618, end_year: 907, sort_order: 1 },
];
const works = [
  {
    id: "jiuchenggong",
    title_zh: "九成宫醴泉铭",
    title_en: null,
    study_category: "bei",
    dynasty_id: "tang",
    dynasty_qualifier: null,
    composition_date: {},
    script: "楷书",
    object_count: 1,
    surviving_object_count: 1,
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

function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      back
    </button>
  );
}

function PlaceProbe() {
  const selected = useSelectedPlace();
  const filter = usePlaceFilter();
  return (
    <output data-testid="place-probe">{`${selected ?? "null"}|${filter.place ?? "none"}`}</output>
  );
}

function renderPage(
  initialEntries: string[] = ["/works"],
  extra?: ReactNode,
  locale: "zh" | "en" = "zh"
) {
  localStorage.setItem("beitie.locale", locale);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <WorksPage />
          <LocationProbe />
          <BackButton />
          {extra}
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

function locationSearch(): string {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return index === -1 ? "" : text.slice(index + 1);
}

function param(name: string): string | null {
  return new URLSearchParams(locationSearch()).get(name);
}

const personDetail = {
  id: "cai-xiang",
  title_zh: "蔡襄",
  title_en: "Cai Xiang",
  aliases: [],
  dynasty_id: "northern-song",
  state: "reviewed",
  works: [],
  objects: [],
};

const placeDetail = {
  id: "place-xian-beilin-museum",
  name_zh: "西安碑林博物馆",
  name_en: "Xi'an Beilin Museum",
  kind: "institution",
  province: "陕西",
  city: "西安",
  longitude: 108.95,
  latitude: 34.24,
  object_count: 2,
  coords_state: "secondary",
  objects: [],
  sources: [],
  notes_zh: [],
  notes_en: [],
};

function pageOf(url: string): number {
  return Number(new URL(url, "http://local").searchParams.get("page") ?? "1");
}

/**
 * 默认按分页信封响应；items 可以是同一列表（所有页）或按页码给出的列表。
 * WorksPage 现在始终发送 page/limit，因此裸数组不再出现在页面请求中。
 */
function mockApi(items: unknown[] | Record<number, unknown[]> = works, total?: number) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/works")) {
      const page = pageOf(url);
      const list = Array.isArray(items) ? items : (items[page] ?? []);
      const totalCount =
        total ??
        (Array.isArray(items)
          ? items.length
          : Object.values(items).reduce((sum, pageItems) => sum + pageItems.length, 0));
      return Promise.resolve(jsonResponse({ items: list, total: totalCount, page, limit: 100 }));
    }
    if (url.includes("/api/people/")) return Promise.resolve(jsonResponse(personDetail));
    if (url.includes("/api/places/")) return Promise.resolve(jsonResponse(placeDetail));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function workCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => String(call[0] as string))
    .filter((url) => url.includes("/api/works"));
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("WorksPage filter flow", () => {
  it("renders works from the API", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();
    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(screen.getByText("共 1 件")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "清除筛选" })).not.toBeInTheDocument();
  });

  it("clears all filters in one step, keeps list preferences and restores them on back", async () => {
    const fetchMock = mockApi([]);
    vi.stubGlobal("fetch", fetchMock);
    const filters =
      "dynasty=tang&category=bei&date_kind=range&q=stone&person=cai-xiang&place=place-xian-beilin-museum&page=2";
    const preferences = "limit=10&sort=id&tag=keep";
    renderPage([`/works?${filters}&${preferences}`]);
    expect(await screen.findByText("没有符合条件的作品。")).toBeInTheDocument();
    expect(screen.getByText("共 0 件")).toBeInTheDocument();

    screen.getByRole("button", { name: "清除筛选" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(locationSearch()).toBe(preferences));
    expect(screen.getByRole("button", { name: "全部" })).toHaveFocus();
    expect(screen.getByLabelText("搜索作品")).toHaveValue("");
    expect(await screen.findByText("暂未收录作品。")).toBeInTheDocument();
    const request = new URL(workCalls(fetchMock).at(-1)!, "http://local");
    expect(Object.fromEntries(request.searchParams)).toEqual({
      limit: "10",
      sort: "id",
      page: "1",
    });

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(locationSearch()).toBe(`${filters}&${preferences}`));
    expect(screen.getByLabelText("纪年类型")).toHaveValue("range");
    expect(screen.getByLabelText("搜索作品")).toHaveValue("stone");
  });

  it("shows a missing dynasty id and a single final result in English", async () => {
    vi.stubGlobal("fetch", mockApi(works, 11));
    renderPage(["/works?dynasty=legacy&page=2&limit=10"], undefined, "en");
    expect(await screen.findByText("11 of 11 works")).toBeInTheDocument();
    expect(screen.getByLabelText("Dynasty")).toHaveDisplayValue("legacy");
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText("Dynasty")).toHaveValue("");
  });

  it("shows the original date and category and sends the date type with the other filters", async () => {
    const fetchMock = mockApi([
      { ...works[0], composition_date: { raw: "贞观六年", year: 632, certainty: "certain" } },
    ]);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?date_kind=certain&dynasty=tang&page=2&limit=1&tag=keep"]);
    const row = await screen.findByRole("link", { name: /九成宫醴泉铭/ });
    expect(row).toHaveTextContent("贞观六年");
    expect(row).toHaveTextContent("碑");
    expect(screen.getByLabelText("纪年类型")).toHaveValue("certain");
    expect(workCalls(fetchMock).at(-1)).toContain("date_kind=certain");
    await userEvent.selectOptions(screen.getByLabelText("纪年类型"), "approximate");
    await waitFor(() => expect(workCalls(fetchMock).at(-1)).toContain("date_kind=approximate"));
    expect(param("dynasty")).toBe("tang");
    expect(param("tag")).toBe("keep");
    expect(param("page")).toBeNull();
    expect(param("limit")).toBe("1");
    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(param("date_kind")).toBe("certain"));
    expect(param("page")).toBe("2");
  });

  it("can browse all categories without losing date constraints and clear the date separately", async () => {
    const fetchMock = mockApi(works);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?category=tie&date_kind=unknown"], undefined, "en");
    expect(screen.getByLabelText("Date type")).toHaveDisplayValue("Date unknown");
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    expect(param("category")).toBeNull();
    expect(param("date_kind")).toBe("unknown");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.selectOptions(screen.getByLabelText("Date type"), "");
    expect(param("date_kind")).toBeNull();
    await waitFor(() => expect(workCalls(fetchMock).at(-1)).not.toContain("date_kind="));
  });

  it("retries a failed request exactly once and clears the error on success", async () => {
    let workCalls = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
      if (url.includes("/api/works")) {
        workCalls += 1;
        if (workCalls === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ detail: "temporary outage" }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            })
          );
        }
        return Promise.resolve(
          jsonResponse({ items: works, total: works.length, page: 1, limit: 100 })
        );
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("temporary outage");
    expect(screen.queryByText("共 0 件")).not.toBeInTheDocument();
    expect(screen.queryByText("暂未收录作品。")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(workCalls).toBe(2);
  });

  it("sends the dynasty filter to the backend when the select changes", async () => {
    const fetchMock = mockApi(works);
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    await screen.findByRole("option", { name: "唐" });
    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0] as string));
      expect(calls.some((u) => u.includes("dynasty=tang"))).toBe(true);
      expect(screen.getByText("九成宫醴泉铭")).toBeInTheDocument();
    });
  });

  it("round-trips a Chinese query with an internal space", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    await userEvent.type(screen.getByLabelText("搜索作品"), "石门 颂");

    await waitFor(() => {
      const search = locationSearch();
      expect(new URLSearchParams(search).get("q")).toBe("石门 颂");
      // 可复制链接：编码后的查询串能原样解码。
      expect(decodeURIComponent(search.replace(/\+/g, " "))).toContain("石门 颂");
    });
  });

  it("clearing one filter keeps the other filters and unknown parameters", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/works?dynasty=tang&category=bei&q=%E7%9F%B3%E9%97%A8&tag=keep"]);

    await userEvent.click(screen.getByRole("button", { name: "碑" }));

    await waitFor(() => {
      expect(param("category")).toBeNull();
      expect(param("dynasty")).toBe("tang");
      expect(param("q")).toBe("石门");
      expect(param("tag")).toBe("keep");
    });
  });

  it("back restores the previous explicit selection", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    await screen.findByRole("option", { name: "唐" });
    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");
    await waitFor(() => expect(param("dynasty")).toBe("tang"));

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(param("dynasty")).toBeNull());
  });

  it("the first keystroke creates a return point; back restores the unfiltered list", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const input = screen.getByLabelText("搜索作品");
    await userEvent.type(input, "石门");
    expect(param("q")).toBe("石门");

    await userEvent.click(screen.getByRole("button", { name: "back" }));

    await waitFor(() => {
      expect(param("q")).toBeNull();
      expect(param("q")).not.toBe("石");
    });
  });

  it("filter -> keyword -> back restores the previous explicit filter", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    await screen.findByRole("option", { name: "唐" });
    await userEvent.selectOptions(screen.getByLabelText("朝代"), "tang");
    await waitFor(() => expect(param("dynasty")).toBe("tang"));

    await userEvent.type(screen.getByLabelText("搜索作品"), "石门");
    expect(param("q")).toBe("石门");

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => {
      expect(param("dynasty")).toBe("tang");
      expect(param("q")).toBeNull();
    });
  });

  it("does not blur on Enter while an IME composition is active", () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const input = screen.getByLabelText("搜索作品");
    input.focus();
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(input).toHaveFocus();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).not.toHaveFocus();
  });

  it("cleans invalid known params, keeps unknown ones and skips page on filter change", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/works?category=xxx&page=0&dynasty=tang&tag=keep"]);

    await waitFor(() => {
      expect(param("category")).toBeNull();
      expect(param("page")).toBeNull();
      expect(param("dynasty")).toBe("tang");
      expect(param("tag")).toBe("keep");
    });
  });

  it("resets page when a filter changes", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/works?dynasty=tang&page=2"]);

    await userEvent.click(screen.getByRole("button", { name: "碑" }));

    await waitFor(() => {
      expect(param("page")).toBeNull();
      expect(param("dynasty")).toBe("tang");
      expect(param("category")).toBe("bei");
    });
  });

  it("exposes selected-place and place-filter semantics separately", () => {
    renderPage(["/works?place=place-xian-beilin-museum"], <PlaceProbe />);
    expect(screen.getByTestId("place-probe")).toHaveTextContent(
      "place-xian-beilin-museum|place-xian-beilin-museum"
    );
  });

  it("always sends the default page and limit so the total is known", async () => {
    const fetchMock = mockApi(works, 150);
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    const last = workCalls(fetchMock).at(-1) ?? "";
    expect(last).toContain("page=1");
    expect(last).toContain("limit=100");
    expect(screen.getByText("第 1 / 2 页")).toBeInTheDocument();
  });

  it("reaches works beyond the first 100 and back restores page 1", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      ...works[0],
      id: `w-${index}`,
      title_zh: `作品${index}`,
    }));
    const secondPage = Array.from({ length: 50 }, (_, index) => ({
      ...works[0],
      id: `w-${100 + index}`,
      title_zh: `作品${100 + index}`,
    }));
    const fetchMock = mockApi({ 1: firstPage, 2: secondPage }, 150);
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("作品0")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "下一页" }));

    await waitFor(() => expect(param("page")).toBe("2"));
    expect(await screen.findByText("作品100")).toBeInTheDocument();
    expect(screen.getByText("第 101–150 件，共 150 件")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(param("page")).toBeNull());
    expect(await screen.findByText("作品0")).toBeInTheDocument();
  });

  it("shows an empty-page state and returns to the first page", async () => {
    const fetchMock = mockApi({ 1: works, 2: [] }, 150);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?page=99"]);

    expect(await screen.findByText("这一页没有结果。")).toBeInTheDocument();
    expect(screen.getByText("共 150 件")).toBeInTheDocument();
    expect(screen.queryByText("第 99 / 2 页")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "回到第一页" }));

    await waitFor(() => expect(param("page")).toBeNull());
    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
  });

  it("resolves and clears a person filter without touching other filters", async () => {
    const fetchMock = mockApi(works);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?person=cai-xiang&dynasty=tang"]);

    expect(await screen.findByText("书家：蔡襄")).toBeInTheDocument();
    await waitFor(() => {
      expect(workCalls(fetchMock).some((url) => url.includes("person=cai-xiang"))).toBe(true);
    });

    await userEvent.click(screen.getByRole("button", { name: "清除书家筛选：蔡襄" }));

    await waitFor(() => {
      expect(param("person")).toBeNull();
      expect(param("dynasty")).toBe("tang");
    });
    await waitFor(() => {
      const last = workCalls(fetchMock).at(-1) ?? "";
      expect(last).not.toContain("person=");
    });
    expect(screen.queryByText(/蔡襄/)).not.toBeInTheDocument();
  });

  it("resolves and clears a place filter", async () => {
    const fetchMock = mockApi(works);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?place=place-xian-beilin-museum"]);

    expect(await screen.findByText("收藏地点：西安碑林博物馆")).toBeInTheDocument();
    await waitFor(() => {
      expect(
        workCalls(fetchMock).some((url) => url.includes("place=place-xian-beilin-museum"))
      ).toBe(true);
    });

    await userEvent.click(screen.getByRole("button", { name: "清除收藏地点筛选：西安碑林博物馆" }));
    await waitFor(() => expect(param("place")).toBeNull());
  });

  it("shows distinct clear labels when both filters are active", async () => {
    vi.stubGlobal("fetch", mockApi(works));
    renderPage(["/works?person=cai-xiang&place=place-xian-beilin-museum"]);

    expect(await screen.findByRole("button", { name: "清除书家筛选：蔡襄" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "清除收藏地点筛选：西安碑林博物馆" })
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "清除书家筛选：蔡襄" }));
    await waitFor(() => expect(param("person")).toBeNull());
    expect(param("place")).toBe("place-xian-beilin-museum");
    expect(screen.getByRole("button", { name: /清除收藏地点筛选/ })).toBeInTheDocument();
  });

  it("localizes filter names and clear labels in English", async () => {
    vi.stubGlobal("fetch", mockApi(works));
    renderPage(["/works?person=cai-xiang"], undefined, "en");

    expect(
      await screen.findByRole("button", {
        name: "Clear Calligrapher filter: Cai Xiang",
      })
    ).toBeInTheDocument();
    expect(screen.getByText("Calligrapher: Cai Xiang")).toBeInTheDocument();
  });

  it("falls back to the filter id when the entity cannot be loaded", async () => {
    const fetchMock = mockApi(works);
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((url: string) =>
      url.includes("/api/people/")
        ? Promise.resolve(
            new Response(JSON.stringify({ detail: "missing" }), {
              status: 404,
              headers: { "Content-Type": "application/json" },
            })
          )
        : (base as (url: string) => Promise<Response>)(url)
    );
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?person=ghost-person"]);

    expect(await screen.findByText("书家：ghost-person")).toBeInTheDocument();
    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
  });

  it("forwards the legacy sort=id parameter to the API", async () => {
    const fetchMock = mockApi(works);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?sort=id"]);

    expect(await screen.findByText("九成宫醴泉铭")).toBeInTheDocument();
    expect(workCalls(fetchMock).at(-1) ?? "").toContain("sort=id");
  });

  it("drops an invalid sort value from the URL", async () => {
    vi.stubGlobal("fetch", mockApi(works));
    renderPage(["/works?sort=year"]);

    await waitFor(() => expect(param("sort")).toBeNull());
  });

  it("refetches page 1 with the changed filter after leaving page 2", async () => {
    const fetchMock = mockApi(works, 150);
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/works?page=2&dynasty=tang"]);

    await waitFor(() => expect(param("page")).toBe("2"));
    await userEvent.click(screen.getByRole("button", { name: "碑" }));

    await waitFor(() => expect(param("page")).toBeNull());
    await waitFor(() => {
      const last = workCalls(fetchMock).at(-1) ?? "";
      expect(last).toContain("page=1");
      expect(last).toContain("category=bei");
      expect(last).toContain("dynasty=tang");
    });
  });
});
