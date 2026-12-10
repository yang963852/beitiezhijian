/**
 * 作品详情（T47）：年代 raw/结构化解释、导读回退、署名角色与确定度、
 * 实物现藏与来源日期；实物请求失败不影响作品正文，缺 workId 时不发请求。
 */

import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkDetailPage } from "../src/pages/WorkDetailPage";
import { enStrings } from "../src/i18n/en";
import { zhStrings } from "../src/i18n/zh";
import { LocaleContext, type Locale } from "../src/i18n/use-locale";

const work = {
  id: "w1",
  title_zh: "曹全碑",
  title_en: "Cao Quan Bei",
  study_category: "bei",
  dynasty_id: "eastern-han",
  dynasty_qualifier: null,
  composition_date: {
    certainty: "approximate",
    year: 185,
    raw: "东汉185年",
    era: "东汉",
  },
  script: "隶书",
  object_count: 1,
  surviving_object_count: 1,
  collections: [],
  aliases: [],
  background_zh: "碑阳记载曹全事迹。",
  background_en: null,
  guide_zh: "此碑立于东汉中平二年。",
  guide_en: null,
  review_state: "reviewed",
  review_note_zh: null,
  review_note_en: null,
  notes_zh: [],
  notes_en: [],
  attributions: [
    {
      role: "calligrapher",
      name_zh: "王羲之",
      name_en: null,
      person_id: "wang-xizhi",
      certainty: "disputed",
      note_zh: null,
      note_en: null,
    },
  ],
  claims: [],
  sources: [
    {
      id: "s1",
      kind: "book",
      title: "金石萃编",
      publisher: "中华书局",
      url: null,
      publication_date: "1820",
      accessed_at: "2026-01-01",
      locator: "卷十八",
      note: null,
    },
  ],
};

const objects = [
  {
    id: "o1",
    work_id: "w1",
    object_type: "rubbing",
    title_zh: "曹全碑拓本",
    title_en: "Rubbing of Cao Quan Bei",
    production_date: {},
    catalog_number: null,
    survival_status: "surviving",
    collection_kind: "collection-institution",
    collection_place: {
      id: "p1",
      name_zh: "西安碑林博物馆",
      name_en: "Xi'an Beilin Museum",
      kind: "institution",
      province: "陕西",
      city: "西安",
      longitude: 108.95,
      latitude: 34.24,
      object_count: 1,
      coords_state: "secondary",
    },
  },
];

const dynasties = [
  {
    id: "eastern-han",
    zh: "东汉",
    en: "Eastern Han",
    start_year: 25,
    end_year: 220,
    sort_order: 3,
  },
];

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(
  options: {
    work?: unknown;
    objects?: unknown;
    objectsError?: boolean;
    workError?: number;
  } = {}
) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/works/w1")) {
      if (options.workError) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "work unavailable" }), {
            status: options.workError,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.resolve(jsonResponse(options.work ?? work));
    }
    if (url.includes("/api/objects")) {
      if (options.objectsError) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "objects outage" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.resolve(jsonResponse(options.objects ?? objects));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function Wrapper({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <LocaleContext.Provider
      value={{ locale, t: locale === "zh" ? zhStrings : enStrings, setLocale: () => {} }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

function renderPage(path = "/works/w1", locale: Locale = "zh") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Wrapper locale={locale}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/works/:workId" element={<WorkDetailPage />} />
            <Route path="/works" element={<WorkDetailPage />} />
          </Routes>
        </MemoryRouter>
      </Wrapper>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WorkDetailPage", () => {
  it("shows the raw date with a structured precision explanation", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByText("约 东汉185年")).toBeInTheDocument();
    expect(screen.getByText("约年：185 年")).toBeInTheDocument();
    expect(screen.getByText("东汉")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "作品背景" })).toBeInTheDocument();
  });

  it("renders Markdown in background and guide without exposing raw syntax", async () => {
    const markdownWork = {
      ...work,
      background_zh: "### 碑石背景\n\n#### 流传\n\n参看[相关作品](../works/w2.md#top)。",
      // 导读是独立文档，只出现 #### 时也映射为 h3，不越过 Section 的 h2。
      guide_zh: "#### 临习提示\n\n先读[颜真卿](../people/yan-zhenqing.md)。",
    };
    vi.stubGlobal("fetch", mockApi({ work: markdownWork }));
    renderPage();

    expect(await screen.findByRole("heading", { level: 3, name: "碑石背景" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "流传" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "临习提示" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /相关作品/ })).toHaveAttribute("href", "/works/w2");
    expect(screen.getByRole("link", { name: /颜真卿/ })).toHaveAttribute(
      "href",
      "/persons/yan-zhenqing"
    );
    // 渲染后不应再出现 Markdown 标题标记。
    expect(screen.queryByText(/###/)).not.toBeInTheDocument();
    expect(screen.queryByText(/####/)).not.toBeInTheDocument();
  });

  it("links an approximate year to the chronology window", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const link = await screen.findByRole("link", { name: "在编年中查看约 185 年" });
    expect(link).toHaveAttribute("href", "/chronology?year=185#work-w1");
  });

  it("uses dynasty positioning for a BCE or range date instead of a fake year", async () => {
    const bce = {
      ...work,
      composition_date: { certainty: "certain", year: -221, raw: "公元前221年" },
    };
    vi.stubGlobal("fetch", mockApi({ work: bce }));
    const { unmount } = renderPage();

    expect(await screen.findByRole("link", { name: "在编年中查看该朝代" })).toHaveAttribute(
      "href",
      "/chronology?dynasty=eastern-han#work-w1"
    );
    unmount();

    const ranged = {
      ...work,
      composition_date: { certainty: "range", range_start: 700, range_end: 750 },
    };
    vi.stubGlobal("fetch", mockApi({ work: ranged }));
    renderPage();
    expect(await screen.findByRole("link", { name: "在编年中查看该朝代" })).toHaveAttribute(
      "href",
      "/chronology?dynasty=eastern-han#work-w1"
    );
  });

  it("falls back to the Chinese guide in English with an explicit missing-translation tag", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage("/works/w1", "en");

    expect(await screen.findByText("此碑立于东汉中平二年。")).toBeInTheDocument();
    // 背景与导读都只有中文：两节各自显示缺译标签。
    expect(screen.getAllByText("English translation unavailable")).toHaveLength(2);
  });

  it("marks bilingual attribution names with the correct language", async () => {
    const bilingual = {
      ...work,
      attributions: [{ ...work.attributions[0], name_en: "Wang Xizhi" }],
    };
    vi.stubGlobal("fetch", mockApi({ work: bilingual }));
    renderPage("/works/w1", "en");

    const link = await screen.findByRole("link", { name: "Wang Xizhi" });
    expect(link).toHaveAttribute("lang", "en");
    expect(screen.getByText(/王羲之/)).toHaveAttribute("lang", "zh-Hans");
  });

  it("renders attribution role, certainty and a person link", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByText("[书写]")).toBeInTheDocument();
    expect(screen.getByText("争议署名")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "王羲之" })).toHaveAttribute(
      "href",
      "/persons/wang-xizhi"
    );
  });

  it("lists objects with type, survival status and current collection place", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByText("拓本 · 存世 · 现藏：西安碑林博物馆")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /曹全碑拓本/ })).toHaveAttribute("href", "/objects/o1");
  });

  it("shows the sources section and access date without requiring a disclosure click", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByRole("heading", { name: "文献来源" })).toBeInTheDocument();
    expect(screen.getByText(/访问日期/)).toBeInTheDocument();
    expect(screen.getByText("2026-01-01")).toBeInTheDocument();
  });

  it("does not render an unsafe source URL as a clickable link", async () => {
    const unsafe = {
      ...work,
      sources: [{ ...work.sources[0], url: "javascript:alert(1)" }],
    };
    vi.stubGlobal("fetch", mockApi({ work: unsafe }));
    renderPage();

    expect(await screen.findByText("javascript:alert(1)")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "javascript:alert(1)" })).not.toBeInTheDocument();
  });

  it("does not link an attribution without a person_id", async () => {
    const noLink = {
      ...work,
      attributions: [{ ...work.attributions[0], person_id: null, certainty: "unknown" }],
    };
    vi.stubGlobal("fetch", mockApi({ work: noLink }));
    renderPage();

    expect(await screen.findByText("王羲之")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "王羲之" })).not.toBeInTheDocument();
    expect(screen.getByText("署名待考")).toBeInTheDocument();
  });

  it("shows an English-only background in the English locale", async () => {
    const englishOnly = {
      ...work,
      background_zh: null,
      background_en: "The stele records Cao Quan's deeds.",
    };
    vi.stubGlobal("fetch", mockApi({ work: englishOnly }));
    renderPage("/works/w1", "en");

    expect(await screen.findByText("The stele records Cao Quan's deeds.")).toBeInTheDocument();
  });

  it("does not request objects when the work is not found", async () => {
    const fetchMock = mockApi({ workError: 404 });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("未找到该记录")).toBeInTheDocument();
    const urls = fetchMock.mock.calls.map((call) => String(call[0] as string));
    expect(urls.some((url) => url.includes("/api/objects"))).toBe(false);
  });

  it("keeps the work text readable when the object request fails", async () => {
    vi.stubGlobal("fetch", mockApi({ objectsError: true }));
    renderPage();

    expect(await screen.findByText(/objects outage/)).toBeInTheDocument();
    expect(screen.getByText("此碑立于东汉中平二年。")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "曹全碑" })).toBeInTheDocument();
  });

  it("does not request objects or a work when the route has no workId", async () => {
    const fetchMock = mockApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage("/works");

    expect(await screen.findByText("未找到该记录")).toBeInTheDocument();
    const urls = fetchMock.mock.calls.map((call) => String(call[0] as string));
    expect(urls.some((url) => url.includes("/api/objects"))).toBe(false);
    expect(urls.some((url) => url.includes("/api/works/"))).toBe(false);
  });

  it("waits for the work request before the guide is shown", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    await waitFor(() => expect(screen.getByText("此碑立于东汉中平二年。")).toBeInTheDocument());
  });
});
