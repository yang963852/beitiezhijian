/**
 * T67 深链接与完整浏览路径：
 * 直接打开带筛选用例并重新挂载、地图→地点→实物→作品→编年、
 * 书家→作品→后退恢复筛选、笔记列表/详情直达。
 */

import { Suspense } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { ThemeProvider } from "../src/theme";
import { routes } from "../src/router";

const dynasties = [
  { id: "han", zh: "汉", en: "Han", start_year: -202, end_year: 220, sort_order: 0 },
];

const placeSummary = {
  id: "p1",
  name_zh: "西安碑林博物馆",
  name_en: "Xi'an Beilin Museum",
  kind: "institution",
  province: "陕西",
  city: "西安",
  longitude: 108.95,
  latitude: 34.24,
  object_count: 1,
  coords_state: "institution",
};

const objectSummary = {
  id: "o1",
  work_id: "w1",
  object_type: "rubbing",
  title_zh: "曹全碑拓本",
  title_en: "Rubbing of Cao Quan Bei",
  production_date: {},
  catalog_number: null,
  survival_status: "surviving",
  collection_kind: "collection-institution",
  collection_place: placeSummary,
};

const workSummary = {
  id: "w1",
  title_zh: "曹全碑",
  title_en: "Cao Quan Bei",
  study_category: "bei",
  dynasty_id: "han",
  dynasty_qualifier: null,
  composition_date: { certainty: "certain", year: 185, raw: "东汉中平二年" },
  chronology: { kind: "certain", start_year: 185, end_year: 185 },
  script: "隶书",
  object_count: 1,
  surviving_object_count: 1,
  collections: [],
};

const workDetail = {
  ...workSummary,
  aliases: [],
  background_zh: "背景。",
  background_en: null,
  guide_zh: "导读。",
  guide_en: null,
  review_state: "reviewed",
  review_note_zh: null,
  review_note_en: null,
  notes_zh: [],
  notes_en: [],
  attributions: [],
  claims: [],
  sources: [],
};

const objectDetail = {
  ...objectSummary,
  dimensions_raw: null,
  dimensions_note: null,
  collection_note_zh: null,
  collection_note_en: null,
  provenance_events: [],
  relationships: [],
  media: [],
  claims: [],
  review_state: "reviewed",
  notes_zh: [],
  notes_en: [],
  sources: [],
};

const placeDetail = {
  ...placeSummary,
  historical_name: null,
  coordinate_meta: null,
  notes_zh: [],
  notes_en: [],
  objects: [objectSummary],
  sources: [],
};

const personSummary = {
  id: "p1",
  title_zh: "王羲之",
  title_en: "Wang Xizhi",
  aliases: ["逸少"],
  dynasty_id: "han",
  state: "reviewed",
  calligrapher_state: "documented",
  roles: ["calligrapher"],
  attributed_work_count: 1,
  attributed_object_count: 0,
  works_preview: [],
};

const personDetail = {
  ...personSummary,
  zh: "简介。",
  en: "Biography.",
  life_dates: null,
  work_links: [
    {
      work: workSummary,
      attributions: [],
      primary_attribution: true,
    },
  ],
  object_links: [],
  objects: [],
  sources: [],
};

const noteSummary = {
  id: "n1",
  title_zh: "示例笔记",
  title_en: "Example note",
  published_at: "2026-12-01",
  summary_zh: null,
  summary_en: null,
};

const noteDetail = {
  id: "n1",
  title_zh: "示例笔记",
  title_en: "Example note",
  published_at: "2026-12-01",
  zh: "正文内容。",
  en: "Body text.",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi() {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/regions")) {
      return Promise.resolve(jsonResponse({ provinces: ["陕西"], cities: { 陕西: ["西安"] } }));
    }
    if (url.includes("/api/places/p1")) return Promise.resolve(jsonResponse(placeDetail));
    if (url.includes("/api/places")) return Promise.resolve(jsonResponse([placeSummary]));
    if (url.includes("/api/objects/o1")) return Promise.resolve(jsonResponse(objectDetail));
    if (url.includes("/api/objects")) return Promise.resolve(jsonResponse([objectSummary]));
    if (url.includes("/api/works/w1")) return Promise.resolve(jsonResponse(workDetail));
    if (url.includes("/api/works")) {
      const search = new URL(url, "http://local").searchParams;
      const page = Number(search.get("page") ?? "1");
      return Promise.resolve(jsonResponse({ items: [workSummary], total: 2, page, limit: 100 }));
    }
    if (url.includes("/api/people/p1")) return Promise.resolve(jsonResponse(personDetail));
    if (url.includes("/api/people")) {
      return Promise.resolve(
        jsonResponse({ items: [personSummary], total: 1, page: 1, limit: 100 })
      );
    }
    if (url.includes("/api/notes/n1")) return Promise.resolve(jsonResponse(noteDetail));
    if (url.includes("/api/notes")) {
      return Promise.resolve(jsonResponse({ items: [noteSummary], total: 1, page: 1, limit: 20 }));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderAt(initialEntries: string[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries });
  const view = render(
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
  return { router, ...view };
}

function requestUrls(fetchMock: ReturnType<typeof vi.fn>): URL[] {
  return fetchMock.mock.calls.map((call) => new URL(String(call[0] as string), "http://local"));
}

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

describe("T67 deep links", () => {
  it("opens a filtered works URL directly and restores the same state after remount", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    const path = "/works?dynasty=han&category=bei&q=%E7%9F%B3%E9%97%A8&page=2";

    const first = renderAt([path]);
    expect(await screen.findByText("曹全碑")).toBeInTheDocument();
    await waitFor(() => {
      const works = requestUrls(fetchMock).filter((url) => url.pathname === "/api/works");
      expect(works.length).toBeGreaterThan(0);
      const last = works.at(-1)!;
      expect(last.searchParams.get("dynasty")).toBe("han");
      expect(last.searchParams.get("category")).toBe("bei");
      expect(last.searchParams.get("q")).toBe("石门");
      expect(last.searchParams.get("page")).toBe("2");
    });
    expect(screen.getByLabelText("搜索作品")).toHaveValue("石门");
    expect(screen.getByLabelText("朝代")).toHaveValue("han");
    expect(screen.getByRole("button", { name: "碑" })).toHaveAttribute("aria-pressed", "true");
    first.unmount();

    // 刷新：同一 URL 重新挂载，筛选与请求保持一致。
    renderAt([path]);
    expect(await screen.findByText("曹全碑")).toBeInTheDocument();
    expect(screen.getByLabelText("搜索作品")).toHaveValue("石门");
    expect(screen.getByLabelText("朝代")).toHaveValue("han");
    await waitFor(() => {
      const works = requestUrls(fetchMock).filter((url) => url.pathname === "/api/works");
      const last = works.at(-1)!;
      expect(last.searchParams.get("q")).toBe("石门");
      expect(last.searchParams.get("page")).toBe("2");
    });
  });

  it("returns from a work or object to the same result, without changing the detail URL", async () => {
    vi.stubGlobal("fetch", mockApi());
    const path = "/works?category=bei&dynasty=han&q=%E6%9B%B9&page=2&limit=1&tag=keep#list";
    const { router } = renderAt([path]);
    const row = await screen.findByRole("link", { name: /曹全碑/ });
    expect(row).toHaveAttribute("href", "/works/w1");
    await userEvent.click(row);

    expect(await screen.findByRole("link", { name: "返回检索结果" })).toHaveAttribute("href", path);
    const footer = screen.getByRole("link", { name: "作品列表" });
    expect(footer).toHaveAttribute("href", path);
    await userEvent.click(footer);
    await waitFor(() => expect(screen.getByRole("link", { name: /曹全碑/ })).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await screen.findByRole("link", { name: /曹全碑拓本/ }));
    await screen.findByRole("heading", { level: 1, name: "曹全碑拓本" });
    expect(screen.getByRole("link", { name: "返回检索结果" })).toHaveAttribute("href", path);
    expect(router.state.location.pathname).toBe("/objects/o1");
    await userEvent.click(screen.getByRole("link", { name: "返回检索结果" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /曹全碑/ })).toHaveFocus());
    expect(screen.getByLabelText("搜索作品")).toHaveValue("曹");
    expect(screen.getByText("第 2 / 2 页")).toBeInTheDocument();
    expect(router.state.location.hash).toBe("#list");
  });

  it("keeps the filtered list available when a result disappears", async () => {
    const api = mockApi();
    const respond = api.getMockImplementation()!;
    api.mockImplementation((url: string) =>
      url.includes("/api/works/w1") ? Promise.resolve(jsonResponse({}, 404)) : respond(url)
    );
    vi.stubGlobal("fetch", api);
    const path = "/works?place=p1&limit=1&page=2";
    renderAt([path]);
    await userEvent.click(await screen.findByRole("link", { name: /曹全碑/ }));
    expect(await screen.findByRole("link", { name: "作品列表" })).toHaveAttribute("href", path);
  });

  it("walks map preview → place → object → work → chronology", async () => {
    vi.stubGlobal("fetch", mockApi());
    const { router } = renderAt(["/?place=p1"]);

    const preview = await screen.findByRole("region", { name: "已选地点" });
    await within(preview).findByText("西安碑林博物馆");
    await userEvent.click(within(preview).getByRole("link", { name: /详情/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/places/p1"));

    expect(
      await screen.findByRole("heading", { level: 1, name: "西安碑林博物馆" })
    ).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("link", { name: /曹全碑拓本/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/objects/o1"));

    expect(await screen.findByRole("heading", { name: "曹全碑拓本" })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("link", { name: "曹全碑" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/works/w1"));

    expect(await screen.findByRole("heading", { name: "曹全碑" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "在编年中定位 185 年" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chronology");
      expect(router.state.location.search).toBe("?year=185");
      expect(router.state.location.hash).toBe("#work-w1");
    });
  });

  it("walks person → work and browser back restores the filtered catalogue", async () => {
    vi.stubGlobal("fetch", mockApi());
    const initial = "/persons?dynasty=han&q=%E7%8E%8B";
    const { router } = renderAt([initial]);

    await userEvent.click(await screen.findByRole("link", { name: /王羲之/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/persons/p1"));

    expect(await screen.findByRole("heading", { level: 1, name: "王羲之" })).toBeInTheDocument();
    const workLink = (await screen.findAllByRole("link", { name: /曹全碑/ })).find(
      (link) => link.getAttribute("href") === "/works/w1"
    );
    expect(workLink).toBeTruthy();
    await userEvent.click(workLink!);
    await waitFor(() => expect(router.state.location.pathname).toBe("/works/w1"));

    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/persons/p1"));

    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/persons");
      expect(router.state.location.search).toBe("?dynasty=han&q=%E7%8E%8B");
    });
  });

  it("opens a note directly and from the public catalogue", async () => {
    vi.stubGlobal("fetch", mockApi());
    const { router } = renderAt(["/notes?q=example&page=2"]);

    await userEvent.click(await screen.findByRole("link", { name: /示例笔记/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/notes/n1"));

    expect(await screen.findByRole("heading", { name: "示例笔记" })).toBeInTheDocument();
    expect(screen.getByText("正文内容。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "返回笔记" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/notes"));
    expect(router.state.location.search).toBe("?q=example&page=2");
  });
});
