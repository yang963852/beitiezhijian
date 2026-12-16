/**
 * §02 从人读到帖：书家 → 作品 → 实物一路保留一行来路「回到书家 · 朝代」；
 * 分享链接与外部直达没有路由 state，只给页面末尾的真实上级目录。
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { readOriginState, readPersonOrigin } from "../src/lib/origin";
import { ObjectDetailPage } from "../src/pages/ObjectDetailPage";
import { PersonDetailPage } from "../src/pages/PersonDetailPage";
import { WorkDetailPage } from "../src/pages/WorkDetailPage";

const dynasties = [
  {
    id: "northern-song",
    zh: "北宋",
    en: "Northern Song",
    start_year: 960,
    end_year: 1127,
    sort_order: 12,
  },
];

const workSummary = {
  id: "wan-an-qiao-ji",
  title_zh: "万安桥记",
  title_en: null,
  study_category: "bei",
  dynasty_id: "northern-song",
  dynasty_qualifier: null,
  composition_date: {},
  chronology: { kind: "unknown", start_year: null, end_year: null },
  script: "楷书",
  object_count: 1,
  surviving_object_count: 1,
  collections: [],
};

const workDetail = {
  ...workSummary,
  aliases: [],
  background_zh: null,
  background_en: null,
  guide_zh: null,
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

const objectSummary = {
  id: "rubbing-wan-an",
  work_id: "wan-an-qiao-ji",
  object_type: "rubbing",
  title_zh: "示例拓本",
  title_en: null,
  production_date: {},
  catalog_number: null,
  survival_status: "surviving",
  collection_kind: "collection-institution",
  collection_place: null,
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

const personDetail = {
  id: "cai-xiang",
  title_zh: "蔡襄",
  title_en: "Cai Xiang",
  aliases: [],
  dynasty_id: "northern-song",
  state: "reviewed",
  calligrapher_state: "documented",
  roles: ["calligrapher"],
  attributed_work_count: 1,
  attributed_object_count: 1,
  works_preview: [],
  zh: "中文简介。",
  en: "English biography.",
  life_dates: null,
  works: [workSummary],
  objects: [objectSummary],
  sources: [],
  work_links: [
    {
      work: workSummary,
      attributions: [
        {
          role: "calligrapher",
          certainty: "documented",
          name_zh: "蔡襄",
          name_en: "Cai Xiang",
          note_zh: null,
          note_en: null,
        },
      ],
      primary_attribution: true,
    },
  ],
  object_links: [
    {
      object: objectSummary,
      attributions: [],
      primary_attribution: true,
    },
  ],
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi() {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/people/cai-xiang")) return Promise.resolve(jsonResponse(personDetail));
    if (url.includes("/api/works/wan-an-qiao-ji")) return Promise.resolve(jsonResponse(workDetail));
    if (url.includes("/api/objects/rubbing-wan-an")) {
      return Promise.resolve(jsonResponse(objectDetail));
    }
    if (url.includes("/api/objects")) return Promise.resolve(jsonResponse([objectSummary]));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderApp(path: string) {
  localStorage.setItem("beitie.locale", "zh");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/persons/:personId" element={<PersonDetailPage />} />
            <Route path="/works/:workId" element={<WorkDetailPage />} />
            <Route path="/objects/:objectId" element={<ObjectDetailPage />} />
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

describe("readPersonOrigin", () => {
  it("accepts only the shape this app writes", () => {
    expect(readPersonOrigin({ origin: { personId: "p", name: "蔡襄", dynasty: "北宋" } })).toEqual({
      personId: "p",
      name: "蔡襄",
      dynasty: "北宋",
    });
    // 朝代未知时保持 null，不补一个朝代名。
    expect(readPersonOrigin({ origin: { personId: "p", name: "蔡襄", dynasty: 12 } })).toEqual({
      personId: "p",
      name: "蔡襄",
      dynasty: null,
    });
  });

  it("rejects absent, foreign or incomplete state", () => {
    expect(readPersonOrigin(undefined)).toBeNull();
    expect(readPersonOrigin(null)).toBeNull();
    expect(readPersonOrigin("origin")).toBeNull();
    expect(readPersonOrigin({})).toBeNull();
    expect(readPersonOrigin({ origin: {} })).toBeNull();
    expect(readPersonOrigin({ origin: { personId: "p" } })).toBeNull();
    expect(readPersonOrigin({ origin: { personId: "", name: "蔡襄" } })).toBeNull();
    expect(readPersonOrigin({ origin: { personId: 7, name: "蔡襄" } })).toBeNull();
  });
});

it("only accepts result links to the works list", () => {
  for (const worksList of ["/works", "/works?q=a&page=2#row", "/works#row"]) {
    expect(readOriginState({ worksList })).toEqual({ worksList });
  }
  for (const worksList of [
    null,
    1,
    "//example.com",
    "https://example.com",
    "/works/w",
    "/works-x",
  ]) {
    expect(readOriginState({ worksList })).toBeUndefined();
  }
});

describe("从人读到帖", () => {
  it("keeps one origin line above the title from the calligrapher into the object", async () => {
    vi.stubGlobal("fetch", mockApi());
    const user = userEvent.setup();
    renderApp("/persons/cai-xiang");

    await user.click(await screen.findByRole("link", { name: /万安桥记/ }));

    const originOnWork = await screen.findByRole("link", { name: /回到书家 · 北宋/ });
    expect(originOnWork).toHaveAttribute("href", "/persons/cai-xiang");
    // 来路只有一行，写在作品标题上方。
    expect(screen.getAllByRole("link", { name: /回到书家/ })).toHaveLength(1);
    const title = screen.getByRole("heading", { level: 1, name: "万安桥记" });
    expect(
      originOnWork.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    await user.click(screen.getByRole("link", { name: /示例拓本/ }));

    // 继续进入实物时来路仍然保留，仍可回到书家。
    const originOnObject = await screen.findByRole("link", { name: /回到书家 · 北宋/ });
    expect(originOnObject).toHaveAttribute("href", "/persons/cai-xiang");
    expect(screen.getAllByRole("link", { name: /回到书家/ })).toHaveLength(1);
  });

  it("invents no origin for a work opened by a direct link", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderApp("/works/wan-an-qiao-ji");

    expect(await screen.findByRole("heading", { level: 1, name: "万安桥记" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /回到书家/ })).not.toBeInTheDocument();
    // 页面末尾的真实上级目录仍然可用。
    expect(screen.getByRole("link", { name: "作品列表" })).toHaveAttribute("href", "/works");
  });

  it("invents no origin for an object opened by a direct link", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderApp("/objects/rubbing-wan-an");

    expect(await screen.findByRole("heading", { level: 1, name: "示例拓本" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /回到书家/ })).not.toBeInTheDocument();
  });
});
