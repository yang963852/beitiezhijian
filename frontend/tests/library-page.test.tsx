/**
 * T59 书家图录：服务端顺序分组、scope=calligrapher、URL 筛选、
 * 分页、未知朝代分组与“不为每张卡片请求详情”。
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { LibraryPage } from "../src/pages/LibraryPage";

const dynasties = [
  {
    id: "eastern-han",
    zh: "东汉",
    en: "Eastern Han",
    start_year: 25,
    end_year: 220,
    sort_order: 3,
  },
  {
    id: "northern-song",
    zh: "北宋",
    en: "Northern Song",
    start_year: 960,
    end_year: 1127,
    sort_order: 12,
  },
];

function person(overrides: Record<string, unknown> = {}) {
  return {
    id: "cai-xiang",
    title_zh: "蔡襄",
    title_en: "Cai Xiang",
    aliases: ["君谟"],
    dynasty_id: "northern-song",
    state: "reviewed",
    calligrapher_state: "documented",
    roles: ["calligrapher"],
    attributed_work_count: 1,
    attributed_object_count: 0,
    works_preview: [
      {
        id: "wan-an-qiao-ji",
        title_zh: "万安桥记",
        title_en: "Wan'an Bridge Record",
        role: "calligrapher",
        certainty: "documented",
      },
    ],
    ...overrides,
  };
}

const people = [
  person(),
  person({
    id: "unknown-era",
    title_zh: "时代待考者",
    title_en: null,
    aliases: [],
    dynasty_id: null,
    state: "draft",
    calligrapher_state: "disputed",
    works_preview: [],
    attributed_object_count: 2,
  }),
  person({
    id: "cao-quan-writer",
    title_zh: "东汉书者",
    dynasty_id: "eastern-han",
    calligrapher_state: "approximate",
    works_preview: [],
  }),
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

function peopleCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => String(call[0] as string))
    .filter((url) => url.includes("/api/people"));
}

function mockApi(items = people, total = items.length) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/people")) {
      return Promise.resolve(jsonResponse({ items, total, page: 1, limit: 100 }));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage(initialEntries: string[] = ["/persons"]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <LibraryPage />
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

describe("LibraryPage", () => {
  it("opens a tall star chart at its first row before zooming", async () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(678);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(550);
    const catalogue = mockApi();
    vi.stubGlobal("fetch", (url: string) => {
      if (url === "/api/person-relations") return Promise.resolve(jsonResponse([]));
      if (url === "/api/people?scope=calligrapher") return Promise.resolve(jsonResponse(people));
      return catalogue(url);
    });
    renderPage(["/persons?view=stars"]);
    const first = await screen.findByRole("button", { name: "东汉" });
    const viewport = first.closest(".star-viewport");
    expect(viewport?.scrollTop).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: "放大星图" }));
    expect(viewport?.scrollTop).toBeGreaterThan(0);
  });

  it("loads all stars, follows a cited connection across periods and restores the list", async () => {
    const catalogue = mockApi();
    const fetchMock = vi.fn((url: string) => {
      if (url === "/api/person-relations") {
        return Promise.resolve(
          jsonResponse([
            {
              from_id: "cai-xiang",
              to_id: "cao-quan-writer",
              type: "model",
              label_zh: "合成取法记录",
              state: "draft",
              sources: [{ id: "ref", title: "合成文献", url: "https://example.org/book" }],
            },
          ])
        );
      }
      if (url === "/api/people?scope=calligrapher") return Promise.resolve(jsonResponse(people));
      return catalogue(url);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "星图" }));
    expect(await screen.findByRole("button", { name: "时代待考" })).toBeInTheDocument();
    expect(peopleCalls(fetchMock)).toContain("/api/people?scope=calligrapher");
    await userEvent.click(screen.getByRole("button", { name: "北宋" }));
    await userEvent.click(screen.getByRole("button", { name: "蔡襄" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "view=stars&dynasty=northern-song&star=cai-xiang"
    );
    expect(await screen.findByText("合成取法记录")).toBeVisible();
    expect(screen.getByRole("link", { name: /合成文献/ })).toHaveAttribute(
      "href",
      "https://example.org/book"
    );
    expect(screen.getByText("草稿")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /东汉书者/ }));
    expect(screen.getByRole("button", { name: "东汉书者" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByTestId("location")).toHaveTextContent(
      "dynasty=eastern-han&star=cao-quan-writer"
    );
    await userEvent.click(screen.getByRole("button", { name: "返回全图" }));
    await userEvent.click(screen.getByRole("button", { name: "图录" }));
    expect(screen.getByTestId("location").textContent).toBe("/persons");
  });

  it("keeps the profile and its attribution warning usable if connections fail", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage(["/persons?view=stars&dynasty=__undated__&star=unknown-era"]);
    expect(await screen.findByText("争议署名")).toBeVisible();
    expect(await screen.findByRole("button", { name: /人物关系加载失败/ })).toBeVisible();
    expect(screen.getByRole("link", { name: /时代待考者/ })).toHaveAttribute(
      "href",
      "/persons/unknown-era"
    );
    await userEvent.click(screen.getByRole("button", { name: "收起书家资料" }));
    expect(screen.getByTestId("location").textContent).not.toContain("star=");
  });

  it("requests the calligrapher scope with pagination and no per-card details", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("蔡襄")).toBeInTheDocument();
    const calls = peopleCalls(fetchMock);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.includes("scope=calligrapher"))).toBe(true);
    expect(calls[0]).toContain("page=1");
    expect(calls[0]).toContain("limit=100");
    // 卡片只消费列表响应，不为每个人物再请求详情。
    expect(fetchMock.mock.calls.some(([url]) => String(url).match(/\/api\/people\/[^?]/))).toBe(
      false
    );
  });

  it("keeps server grouping order and shows the pending-period group", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByRole("heading", { name: "北宋" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "时代待考" })).toBeInTheDocument();
    expect(screen.getByText("时代待考者")).toBeInTheDocument();
    // 未知朝代组始终排在最后，即使列表数据顺序异常。
    const headings = screen.getAllByRole("heading").map((node) => node.textContent);
    expect(headings.indexOf("时代待考")).toBe(headings.length - 1);
  });

  it("shows state, roles and works preview without calling them representative works", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByText("有据署名")).toBeInTheDocument();
    expect(screen.getByText("大致署名")).toBeInTheDocument();
    expect(screen.getByText("争议署名")).toBeInTheDocument();
    expect(screen.getByText("草稿")).toBeInTheDocument();
    expect(screen.queryByText("Wan'an Bridge Record")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /万安桥记/ })).toHaveAttribute(
      "href",
      "/works/wan-an-qiao-ji"
    );
    expect(screen.queryByText(/代表作/)).not.toBeInTheDocument();
    // 只有实物署名时显示实物数量，不隐藏人物。
    expect(screen.getByText("另有 2 件实物署名")).toBeInTheDocument();
  });

  it("writes the name query to the URL and sends it to the API", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    await screen.findByText("蔡襄");
    await userEvent.type(screen.getByLabelText("搜索书家"), "蔡");

    await waitFor(() => {
      expect(screen.getByTestId("location").textContent).toContain("q=%E8%94%A1");
      expect(peopleCalls(fetchMock).some((url) => url.includes("q=%E8%94%A1"))).toBe(true);
    });
  });

  it("honours an explicit scope=all URL while defaulting the catalogue to calligraphers", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/persons?scope=all"]);

    expect(await screen.findByText("蔡襄")).toBeInTheDocument();
    expect(screen.getByText("共 3 位人物")).toBeInTheDocument();
    expect(peopleCalls(fetchMock)[0]).toContain("scope=all");
  });

  it("cleans an invalid scope back to the calligrapher default", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/persons?scope=invalid"]);

    await waitFor(() => {
      expect(screen.getByTestId("location").textContent).toBe("/persons");
      expect(peopleCalls(fetchMock).some((url) => url.includes("scope=calligrapher"))).toBe(true);
    });
  });

  it("restores filters from the URL and resets page when the dynasty changes", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/persons?q=%E8%94%A1&dynasty=northern-song&page=3"]);

    await waitFor(() => {
      expect(peopleCalls(fetchMock).some((url) => url.includes("q=%E8%94%A1"))).toBe(true);
    });
    // 朝代选项加载后，URL 中的 dynasty 才有一个匹配的 option。
    await screen.findByRole("option", { name: "北宋" });
    const select = screen.getByLabelText("朝代") as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("northern-song"));

    await userEvent.selectOptions(select, "eastern-han");

    await waitFor(() => {
      const search = screen.getByTestId("location").textContent ?? "";
      expect(search).toContain("dynasty=eastern-han");
      expect(search).not.toContain("page=3");
      expect(peopleCalls(fetchMock).some((url) => url.includes("dynasty=eastern-han"))).toBe(true);
    });
  });

  it("renders pagination for more than one page and writes page on click", async () => {
    const fetchMock = mockApi(people, 250);
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("第 1 / 3 页")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "下一页" }));

    await waitFor(() => {
      expect(screen.getByTestId("location").textContent).toContain("page=2");
      expect(peopleCalls(fetchMock).some((url) => url.includes("page=2"))).toBe(true);
    });
  });

  it("surfaces a dynasty-name failure while keeping the person list usable", async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/dynasties")) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "dynasties down" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/api/people")) {
        return Promise.resolve(
          jsonResponse({ items: people, total: people.length, page: 1, limit: 100 })
        );
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("dynasties down");
    // 两个有朝代的人物分组都无法解析名称；列表仍可用。
    expect((await screen.findAllByText("朝代名称暂不可用")).length).toBeGreaterThan(0);
    expect(screen.getByText("蔡襄")).toBeInTheDocument();
  });

  it("shows an empty state without pretending the request failed", async () => {
    vi.stubGlobal("fetch", mockApi([], 0));
    renderPage();

    expect(await screen.findByText("没有符合条件的书家。")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
