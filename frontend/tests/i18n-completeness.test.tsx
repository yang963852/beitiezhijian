/**
 * T66 全站中英文完整性回归：
 * 双语字段回退与缺译提示、枚举标签、英文单复数、目录编号与设置控件。
 */

import type { ReactNode } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { enStrings } from "../src/i18n/en";
import { zhStrings } from "../src/i18n/zh";
import { LocaleProvider } from "../src/i18n";
import { useLocale } from "../src/i18n/use-locale";
import { ThemeProvider } from "../src/theme";
import { Shell } from "../src/components/layout/Shell";
import { WorkDetailPage } from "../src/pages/WorkDetailPage";
import { ObjectDetailPage } from "../src/pages/ObjectDetailPage";
import { PlaceDetailPage } from "../src/pages/PlaceDetailPage";
import { WorksPage } from "../src/pages/WorksPage";
import { MapPage } from "../src/pages/MapPage";

const dynasties = [
  { id: "han", zh: "汉", en: "Han", start_year: -202, end_year: 220, sort_order: 0 },
];

const place = {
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
  collection_place: place,
};

const work = {
  id: "w1",
  title_zh: "曹全碑",
  title_en: "Cao Quan Bei",
  study_category: "bei",
  dynasty_id: "han",
  dynasty_qualifier: null,
  composition_date: { certainty: "certain", year: 185, raw: "东汉中平二年" },
  script: "隶书",
  object_count: 1,
  surviving_object_count: 1,
  collections: [],
  aliases: [],
  background_zh: "中文背景。",
  background_en: "English background.",
  guide_zh: "中文导读。",
  guide_en: "English guide.",
  review_state: "reviewed",
  review_note_zh: "中文按语。",
  review_note_en: "English editor note.",
  notes_zh: ["中文待考。"],
  notes_en: ["English open question."],
  attributions: [],
  claims: [
    {
      id: "c1",
      kind: "source-report",
      predicate: "date",
      value: "中文考证。",
      voice: null,
      stance: "neutral",
      certainty: "documented",
      locator: "卷一",
    },
  ],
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

const objectDetail = {
  ...objectSummary,
  dimensions_raw: "纵 100 厘米",
  dimensions_note: null,
  collection_note_zh: "中文馆藏注。",
  collection_note_en: "English collection note.",
  provenance_events: [
    {
      id: "e1",
      type: "出土",
      date: {},
      place_id: null,
      place_wording: "郃阳",
      short_label: "明万历出土",
      summary_zh: "中文流传摘要。",
      summary_en: "English provenance summary.",
      certainty: "documented",
      sources: [],
    },
  ],
  relationships: [],
  media: [],
  claims: [
    {
      id: "c2",
      kind: "scholarly-opinion",
      predicate: "date",
      value: "中文实物考证。",
      voice: null,
      stance: "neutral",
      certainty: "disputed",
      locator: "卷二",
    },
  ],
  review_state: "reviewed",
  notes_zh: ["中文实物待考。"],
  notes_en: ["English object question."],
  sources: [],
};

const placeDetail = {
  ...place,
  historical_name: "旧称碑林",
  coordinate_meta: { verification: "institution" },
  notes_zh: ["中文地点待考。"],
  notes_en: ["English place question."],
  objects: [objectSummary],
  sources: [],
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

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(options: { work?: unknown; objects?: unknown; objectDetail?: unknown } = {}) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/works/w1")) {
      return Promise.resolve(jsonResponse(options.work ?? work));
    }
    if (url.includes("/api/objects/o1")) {
      return Promise.resolve(jsonResponse(options.objectDetail ?? objectDetail));
    }
    if (url.includes("/api/objects")) {
      return Promise.resolve(jsonResponse(options.objects ?? [objectSummary]));
    }
    if (url.includes("/api/places/p1")) return Promise.resolve(jsonResponse(placeDetail));
    if (url.includes("/api/places")) return Promise.resolve(jsonResponse([place]));
    if (url.includes("/api/regions")) {
      return Promise.resolve(jsonResponse({ provinces: ["陕西"], cities: { 陕西: ["西安"] } }));
    }
    if (url.includes("/api/works")) {
      return Promise.resolve(jsonResponse({ items: [workSummary], total: 1, page: 1, limit: 100 }));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage(locale: "zh" | "en", path: string, route: string, element: ReactNode) {
  localStorage.setItem("beitie.locale", locale);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <ThemeProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path={route} element={element} />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

/** 验收要求：任何可见按钮都必须有可访问名称。 */
function expectNoEmptyButtons() {
  for (const button of screen.queryAllByRole("button")) {
    expect(button).toHaveAccessibleName();
  }
}

/** 语言切换探针：切换语言时不得改动路径、ID 或查询串。 */
function LocaleSwitchProbe() {
  const { setLocale } = useLocale();
  const location = useLocation();
  return (
    <>
      <button type="button" onClick={() => setLocale("en")}>
        switch-en
      </button>
      <output data-testid="location">{`${location.pathname}${location.search}`}</output>
    </>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "zh-Hans";
});

describe("T66 dictionary", () => {
  it("uses locale-aware counts and separators", () => {
    expect(enStrings.objectCountLabel(1)).toBe("1 object");
    expect(enStrings.objectCountLabel(2)).toBe("2 objects");
    expect(enStrings.chronologyTotal(1)).toBe("1 work");
    expect(enStrings.notesTotal(1)).toBe("1 note");
    expect(enStrings.personsTotal(1)).toBe("1 calligrapher");
    expect(enStrings.personsTotalAll(1)).toBe("1 person");
    expect(enStrings.personObjectCount(1)).toBe("1 object attribution");
    expect(enStrings.labelSeparator).toBe(": ");
    expect(zhStrings.labelSeparator).toBe("：");
    expect(zhStrings.objectCountLabel(1)).toBe("1 件实物");
  });
});

describe("T66 bilingual content", () => {
  it("keeps the current record and query string when switching language", async () => {
    vi.stubGlobal("fetch", mockApi());
    localStorage.setItem("beitie.locale", "zh");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <LocaleProvider>
          <MemoryRouter initialEntries={["/works/w1?q=%E7%9F%B3%E9%97%A8"]}>
            <Routes>
              <Route
                path="/works/:workId"
                element={
                  <>
                    <WorkDetailPage />
                    <LocaleSwitchProbe />
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        </LocaleProvider>
      </QueryClientProvider>
    );

    expect(await screen.findByText("中文按语。")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/works/w1?q=%E7%9F%B3%E9%97%A8");

    await userEvent.click(screen.getByRole("button", { name: "switch-en" }));

    expect(await screen.findByText("English editor note.")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/works/w1?q=%E7%9F%B3%E9%97%A8");
  });

  it("prefers English notes, claims, collection place and access date in English", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage("en", "/works/w1", "/works/:workId", <WorkDetailPage />);

    expect(await screen.findByText("English editor note.")).toBeInTheDocument();
    expect(screen.getByText("English open question.")).toBeInTheDocument();
    expect(screen.getByText(/\[Source report\]/)).toBeInTheDocument();
    expect(
      screen.getByText((_, element) => element?.textContent === "Accessed: 2026-01-01")
    ).toBeInTheDocument();
    expect(await screen.findByText(/Held by: Xi'an Beilin Museum/)).toBeInTheDocument();
    expect(screen.queryByText("中文按语。")).not.toBeInTheDocument();
    expectNoEmptyButtons();
  });

  it("marks missing English notes instead of falling back to Chinese", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi({
        work: { ...work, review_note_en: null, notes_en: [] },
      })
    );
    renderPage("en", "/works/w1", "/works/:workId", <WorkDetailPage />);

    expect(await screen.findByText("English translation unavailable")).toBeInTheDocument();
    expect(screen.queryByText("中文按语。")).not.toBeInTheDocument();
    expect(screen.queryByText("中文待考。")).not.toBeInTheDocument();
  });

  it("prefers English provenance, collection notes and notes on object detail", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage("en", "/objects/o1", "/objects/:objectId", <ObjectDetailPage />);

    expect(await screen.findByText("English provenance summary.")).toBeInTheDocument();
    expect(screen.getByText("English collection note.")).toBeInTheDocument();
    expect(screen.getByText("English object question.")).toBeInTheDocument();
    expect(screen.getByText(/\[Scholarly opinion\]/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Xi'an Beilin Museum" })).toBeInTheDocument();
    expect(screen.queryByText("中文馆藏注。")).not.toBeInTheDocument();
    expectNoEmptyButtons();
  });

  it("prefers English place notes and falls back explicitly when missing", async () => {
    vi.stubGlobal("fetch", mockApi());
    const first = renderPage("en", "/places/p1", "/places/:placeId", <PlaceDetailPage />);
    expect(await screen.findByText("English place question.")).toBeInTheDocument();
    expect(screen.queryByText("中文地点待考。")).not.toBeInTheDocument();
    expectNoEmptyButtons();
    first.unmount();

    localStorage.setItem("beitie.locale", "en");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.includes("/api/places/p1")
          ? Promise.resolve(jsonResponse({ ...placeDetail, notes_en: [] }))
          : Promise.reject(new Error(`unexpected ${url}`))
      )
    );
    renderPage("en", "/places/p1", "/places/:placeId", <PlaceDetailPage />);
    expect(await screen.findByText("English translation unavailable")).toBeInTheDocument();
    expect(screen.queryByText("中文地点待考。")).not.toBeInTheDocument();
  });

  it("shows English object titles and singular counts in the map place preview", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage("en", "/?place=p1", "/", <MapPage mapConfigured={false} />);

    await screen.findByText("Rubbing of Cao Quan Bei");
    const preview = screen.getByRole("region", { name: "Selected place" });
    expect(within(preview).getByText("Rubbing of Cao Quan Bei")).toBeInTheDocument();
    expect(within(preview).getByText("1 object")).toBeInTheDocument();
    expect(within(preview).queryByText("曹全碑拓本")).not.toBeInTheDocument();
    expectNoEmptyButtons();
  });

  it("uses Arabic catalogue numbers in English and CJK numbers in Chinese", async () => {
    vi.stubGlobal("fetch", mockApi());
    const first = renderPage("en", "/works", "/works", <WorksPage />);
    const englishLink = await screen.findByRole("link", { name: /Cao Quan Bei/ });
    expect(within(englishLink).getByText("1")).toBeInTheDocument();
    first.unmount();

    localStorage.setItem("beitie.locale", "zh");
    renderPage("zh", "/works", "/works", <WorksPage />);
    const chineseLink = await screen.findByRole("link", { name: /曹全碑/ });
    expect(within(chineseLink).getByText("一")).toBeInTheDocument();
  });

  it("labels the theme control with English punctuation", async () => {
    localStorage.setItem("beitie.locale", "en");
    localStorage.setItem("beitie.theme", "light");
    render(
      <LocaleProvider>
        <ThemeProvider>
          <MemoryRouter initialEntries={["/"]}>
            <Routes>
              <Route path="/" element={<Shell />}>
                <Route index element={<div />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </LocaleProvider>
    );

    expect(await screen.findByText("Between Steles")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Theme: Light" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "中文" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "EN" })).toBeInTheDocument();
    expectNoEmptyButtons();
  });
});
