/**
 * T60 书家详情：生卒、角色/确定度、主要署名与其他关联、实物、来源、
 * 书家→作品/实物/编年链接与返回图录；不把关联写成代表作。
 */

import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { PersonDetailPage } from "../src/pages/PersonDetailPage";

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

const primaryWork = {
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

const otherWork = {
  ...primaryWork,
  id: "hu-jin-tie",
  title_zh: "扈从帖",
  script: null,
};

const object = {
  id: "rubbing-wan-an",
  work_id: "wan-an-qiao-ji",
  object_type: "rubbing",
  title_zh: "示例拓本",
  title_en: null,
  production_date: {},
  catalog_number: null,
  survival_status: "surviving",
  collection_kind: "collection-institution",
  collection_place: {
    id: "place-xian-beilin-museum",
    name_zh: "西安碑林博物馆",
    name_en: "Xi'an Beilin Museum",
    kind: "institution",
    province: "陕西",
    city: "西安",
    longitude: null,
    latitude: null,
    object_count: 1,
    coords_state: "secondary",
  },
};

const personDetail = {
  id: "cai-xiang",
  title_zh: "蔡襄",
  title_en: "Cai Xiang",
  aliases: ["君谟"],
  dynasty_id: "northern-song",
  state: "reviewed",
  calligrapher_state: "documented",
  roles: ["calligrapher", "author"],
  attributed_work_count: 2,
  attributed_object_count: 1,
  works_preview: [],
  zh: "中文简介。",
  en: "English biography.",
  life_dates: {
    birth: { kind: "approximate", year: 1012, raw: "约 1012" },
    death: { kind: "certain", year: 1067 },
  },
  works: [primaryWork, otherWork],
  objects: [object],
  sources: [
    {
      id: "src-cai-xiang",
      kind: "book",
      title: "示例文献",
      publisher: "示例出版社",
      url: "https://example.com/source",
      publication_date: "2026",
      accessed_at: "2026-12-09",
      locator: "卷一",
      note: null,
    },
  ],
  work_links: [
    {
      work: primaryWork,
      attributions: [
        {
          role: "calligrapher",
          certainty: "documented",
          name_zh: "蔡襄",
          name_en: "Cai Xiang",
          note_zh: null,
          note_en: null,
        },
        {
          role: "author",
          certainty: "documented",
          name_zh: "蔡襄",
          name_en: "Cai Xiang",
          note_zh: null,
          note_en: null,
        },
      ],
      primary_attribution: true,
    },
    {
      work: otherWork,
      attributions: [
        {
          role: "author",
          certainty: "disputed",
          name_zh: "蔡襄",
          name_en: "Cai Xiang",
          note_zh: null,
          note_en: null,
        },
      ],
      primary_attribution: false,
    },
  ],
  object_links: [
    {
      object,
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
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(detail: unknown = personDetail, status = 200) {
  return vi.fn((url: string) => {
    if (url.includes("/api/dynasties")) return Promise.resolve(jsonResponse(dynasties));
    if (url.includes("/api/people/cai-xiang")) {
      return Promise.resolve(jsonResponse(detail, status));
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage(locale: "zh" | "en" = "zh") {
  localStorage.setItem("beitie.locale", locale);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/persons/cai-xiang"]}>
          <Routes>
            <Route path="/persons/:personId" element={<PersonDetailPage />} />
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

describe("PersonDetailPage", () => {
  it("shows life dates, roles, primary works, other associations and sources", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByRole("heading", { name: "蔡襄" })).toBeInTheDocument();
    expect(screen.getByText("生 约 1012；卒 1067 年")).toBeInTheDocument();
    expect(screen.getByText("书写 · 撰文")).toBeInTheDocument();

    expect(screen.getByText("主要署名作品")).toBeInTheDocument();
    expect(screen.getByText("其他关联")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /万安桥记/ })).toHaveAttribute(
      "href",
      "/works/wan-an-qiao-ji"
    );
    expect(screen.getByRole("link", { name: /扈从帖/ })).toHaveAttribute(
      "href",
      "/works/hu-jin-tie"
    );
    // 同一作品的多个角色合并在一张卡片下，不重复出现。
    expect(screen.getAllByText("万安桥记")).toHaveLength(1);
    expect(screen.getByText("书写 · 有据署名；撰文 · 有据署名")).toBeInTheDocument();
    expect(screen.getByText("撰文 · 争议署名")).toBeInTheDocument();
    // 未知创作年代由 WorkCard 显示“待考”，不构造虚构年份。
    expect(screen.getAllByText(/待考/).length).toBeGreaterThan(0);

    expect(screen.getByRole("link", { name: /示例拓本/ })).toHaveAttribute(
      "href",
      "/objects/rubbing-wan-an"
    );
    expect(screen.getByText("示例文献")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "https://example.com/source" })).toHaveAttribute(
      "rel",
      "noopener noreferrer"
    );
    expect(screen.getByRole("link", { name: "在编年中查看该朝代" })).toHaveAttribute(
      "href",
      "/chronology?dynasty=northern-song"
    );
    expect(screen.getByRole("link", { name: "书家" })).toHaveAttribute("href", "/persons");
    expect(screen.queryByText(/代表作/)).not.toBeInTheDocument();
  });

  it("renders biographies as Markdown with person links and language attributes", async () => {
    const markdownPerson = {
      ...personDetail,
      zh: "### 生平\n\n曾任[端明殿学士](duan-ming-dian.md)，与[蔡京](../people/cai-jing.md)同朝。",
      en: "### Life\n\nContemporary of [Cai Jing](../people/cai-jing.md).",
    };
    vi.stubGlobal("fetch", mockApi(markdownPerson));
    const { container } = renderPage();

    expect(await screen.findByRole("heading", { level: 3, name: "生平" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Life" })).toBeInTheDocument();
    // 裸 .md 与小传中的 ../people/ 都指向人物页。
    expect(screen.getByRole("link", { name: "端明殿学士" })).toHaveAttribute(
      "href",
      "/persons/duan-ming-dian"
    );
    expect(screen.getByRole("link", { name: "蔡京" })).toHaveAttribute("href", "/persons/cai-jing");
    expect(screen.getByRole("link", { name: "Cai Jing" })).toHaveAttribute(
      "href",
      "/persons/cai-jing"
    );
    expect(screen.queryByText(/###/)).not.toBeInTheDocument();

    // 中文为界面语言时，英文小传是次要版本并保留 lang 属性。
    expect(container.querySelector(".markdown-prose--muted")).toHaveAttribute("lang", "en");
  });

  it("uses the interface language for the name and life dates", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage("en");

    expect(await screen.findByRole("heading", { name: "Cai Xiang" })).toBeInTheDocument();
    expect(screen.getByText("b. c. 1012; d. 1067")).toBeInTheDocument();
    expect(screen.getByText("Works with primary attribution")).toBeInTheDocument();
    expect(screen.getByText("Other associations")).toBeInTheDocument();
    expect(screen.getByText("Northern Song")).toBeInTheDocument();
    expect(screen.getByText("English biography.")).toBeInTheDocument();
    expect(screen.getByText(/Xi'an Beilin Museum/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Calligraphers" })).toHaveAttribute(
      "href",
      "/en/persons"
    );
  });

  it("marks draft records with a dedicated draft label", async () => {
    vi.stubGlobal("fetch", mockApi({ ...personDetail, state: "draft" }));
    renderPage();

    expect(await screen.findByText("草稿")).toBeInTheDocument();
    expect(screen.queryByText("编辑按语")).not.toBeInTheDocument();
  });

  it("points to a sourced biography without parsing years out of its prose", async () => {
    vi.stubGlobal("fetch", mockApi({ ...personDetail, life_dates: null, zh: "某年（1012）" }));
    renderPage();
    expect(await screen.findByText("生卒未单列，参见下方小传")).toBeInTheDocument();
    expect(screen.queryByText("生 1012 年")).not.toBeInTheDocument();
  });

  it("hides structured life dates when no person-level source exists", async () => {
    vi.stubGlobal("fetch", mockApi({ ...personDetail, sources: [] }));
    renderPage();

    expect(await screen.findByText("生卒待考")).toBeInTheDocument();
    expect(screen.queryByText("生 约 1012；卒 1067 年")).not.toBeInTheDocument();
  });

  it("marks missing life dates and empty lists without inventing values", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi({
        ...personDetail,
        life_dates: null,
        works: [],
        objects: [],
        work_links: [],
        object_links: [],
        sources: [],
      })
    );
    renderPage();

    expect(await screen.findByText("生卒待考")).toBeInTheDocument();
    expect(screen.getByText("暂无作品记录。")).toBeInTheDocument();
    expect(screen.getByText("暂无实物记录。")).toBeInTheDocument();
    expect(screen.queryByText("主要署名作品")).not.toBeInTheDocument();
    expect(screen.queryByText("文献来源")).not.toBeInTheDocument();
  });

  it("renders the entity 404 without a retry button", async () => {
    vi.stubGlobal("fetch", mockApi({ detail: "person missing not found" }, 404));
    renderPage();

    expect(await screen.findByRole("heading", { name: "未找到该记录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "书家" })).toHaveAttribute("href", "/persons");
    expect(screen.queryByRole("button", { name: "重新加载" })).not.toBeInTheDocument();
  });
});
