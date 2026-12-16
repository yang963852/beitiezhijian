/**
 * 中英文内容分离：实体名称拼音回退、单语字段英文/拼音转换、
 * 英文页不混入中文原文，中文页保持原始纪年与中文名。
 */

import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { WorkDetailPage } from "../src/pages/WorkDetailPage";
import { formatCompositionDate } from "../src/lib/dates";
import {
  cityLabel,
  dynastyQualifierLabel,
  eventTypeLabel,
  locatorLabel,
  provinceLabel,
  relationshipLabel,
  scriptLabel,
} from "../src/lib/labels";
import { entityAliases, entityName } from "../src/lib/localized";
import { hasCjk, pinyinFromId, toPinyin } from "../src/lib/pinyin";

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const work = {
  id: "jiu-cheng-gong-li-quan-ming",
  title_zh: "九成宫醴泉铭",
  title_en: null,
  study_category: "bei",
  dynasty_id: "tang",
  dynasty_qualifier: "唐初",
  composition_date: { certainty: "certain", year: 632, raw: "贞观六年" },
  chronology: { kind: "certain", start_year: 632, end_year: 632 },
  script: "楷书",
  object_count: 0,
  surviving_object_count: 0,
  collections: [],
  aliases: ["醴泉铭"],
  background_zh: "背景。",
  background_en: null,
  guide_zh: null,
  guide_en: null,
  review_state: "reviewed",
  review_note_zh: null,
  review_note_en: null,
  notes_zh: [],
  notes_en: [],
  attributions: [],
  claims: [
    {
      id: "c1",
      kind: "source-report",
      predicate: "date",
      value: "碑立于贞观六年。",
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
      publisher: null,
      url: null,
      publication_date: null,
      accessed_at: "2026-01-01",
      locator: "卷一",
      note: null,
    },
  ],
};

function mockApi() {
  return vi.fn((url: string) => {
    if (url.includes("/api/works/w1")) return Promise.resolve(jsonResponse(work));
    if (url.includes("/api/dynasties")) {
      return Promise.resolve(
        jsonResponse([
          { id: "tang", zh: "唐", en: "Tang", start_year: 618, end_year: 907, sort_order: 0 },
        ])
      );
    }
    if (url.includes("/api/objects")) return Promise.resolve(jsonResponse([]));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderDetail(locale: "zh" | "en") {
  localStorage.setItem("beitie.locale", locale);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/works/w1"]}>
          <Routes>
            <Route path="/works/:workId" element={<WorkDetailPage />} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.lang = "zh-Hans";
});

describe("pinyin fallback", () => {
  it("turns pinyin slugs into readable names and keeps numeric ids intact", () => {
    expect(pinyinFromId("cao-quan-bei")).toBe("Cao Quan Bei");
    expect(pinyinFromId("stele-cao-quan")).toBe("Cao Quan");
    expect(pinyinFromId("place-xian-beilin-museum")).toBe("Xian Beilin Museum");
    expect(pinyinFromId("work-001")).toBe("Work 001");
    expect(pinyinFromId("")).toBe("");
  });

  it("transliterates common characters and reports CJK presence", () => {
    expect(toPinyin("隶书")).toBe("Li Shu");
    expect(toPinyin("金石萃编")).toBe("Jin Shi Cui Bian");
    expect(hasCjk("Cao Quan Bei")).toBe(false);
    expect(hasCjk("曹全碑")).toBe(true);
  });

  it("picks entity names per language and falls back to the id slug", () => {
    const entity = { id: "cao-quan-bei", title_zh: "曹全碑", title_en: null };
    expect(entityName(entity, "zh")).toBe("曹全碑");
    expect(entityName(entity, "en")).toBe("Cao Quan Bei");
    expect(entityName({ ...entity, title_en: "Cao Quan Stele" }, "en")).toBe("Cao Quan Stele");
    expect(entityAliases(["景完", "Cao"], "en")).toEqual(["Jing Wan", "Cao"]);
  });
});

describe("single-language field labels", () => {
  it("translates scripts, periods and event types with pinyin fallback", () => {
    expect(scriptLabel("隶书", "en")).toBe("Clerical script (Lishu)");
    expect(scriptLabel("鸟虫篆", "en")).toBe("Bird-worm seal script (Niaochongzhuan)");
    expect(scriptLabel("漆书", "en")).toBe("Qi Shu");
    expect(dynastyQualifierLabel("东汉晚期", "Eastern Han", "en")).toBe("Late Eastern Han");
    expect(dynastyQualifierLabel("唐初", "Tang", "en")).toBe("Early Tang");
    expect(dynastyQualifierLabel("未见记载", "Tang", "en")).toBe("Tang");
    expect(eventTypeLabel("出土", "en")).toBe("Unearthed");
    expect(relationshipLabel("rubbing-of", "zh")).toBe("拓本");
    expect(relationshipLabel("rubbing-of", "en")).toBe("Rubbing of");
  });

  it("localizes provinces, cities and citation locators", () => {
    expect(provinceLabel("陕西", "zh")).toBe("陕西");
    expect(provinceLabel("陕西", "en")).toBe("Shaanxi");
    expect(provinceLabel("shaanxi", "en")).toBe("Shaanxi");
    expect(cityLabel("西安", "en")).toBe("Xi'an");
    expect(cityLabel("郃阳", "en")).toBe("He Yang");
    expect(locatorLabel("卷一", "en")).toBe("Vol. 1");
    expect(locatorLabel("卷十八", "en")).toBe("Vol. 18");
    expect(locatorLabel("卷一", "zh")).toBe("卷一");
  });

  it("uses structured years instead of Chinese raw dates on the English page", () => {
    const date = { certainty: "certain", year: 632, raw: "贞观六年" };
    expect(formatCompositionDate(date, "zh")).toBe("贞观六年");
    expect(formatCompositionDate(date, "en")).toBe("632");
    expect(formatCompositionDate({ era: "东汉" }, "en")).toBe("Eastern Han (dynasty only)");
  });
});

describe("separated entity rendering", () => {
  it("renders an English page without Chinese prose or titles", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderDetail("en");

    expect(
      await screen.findByRole("heading", { name: "Jiu Cheng Gong Li Quan Ming" })
    ).toBeInTheDocument();
    expect(screen.getByText("Early Tang")).toBeInTheDocument();
    expect(screen.getByText("632")).toBeInTheDocument();
    expect(screen.getByText("Regular script (Kaishu)")).toBeInTheDocument();
    expect(screen.getByText("Translation unavailable")).toBeInTheDocument();
    expect(screen.getByText("English translation unavailable")).toBeInTheDocument();
    expect(screen.getByText("Jin Shi Cui Bian")).toBeInTheDocument();
    expect(screen.getAllByText(/Vol\. 1/).length).toBeGreaterThan(0);

    // 中文题名、原始纪年、背景与考证原句都不出现在英文页。
    expect(screen.queryByText("九成宫醴泉铭")).not.toBeInTheDocument();
    expect(screen.queryByText("贞观六年")).not.toBeInTheDocument();
    expect(screen.queryByText("背景。")).not.toBeInTheDocument();
    expect(screen.queryByText("碑立于贞观六年。")).not.toBeInTheDocument();
    expect(screen.queryByText("楷书")).not.toBeInTheDocument();
  });

  it("keeps the Chinese page Chinese-only with raw dates", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderDetail("zh");

    expect(await screen.findByRole("heading", { name: "九成宫醴泉铭" })).toBeInTheDocument();
    expect(screen.getByText("唐初")).toBeInTheDocument();
    expect(screen.getByText("贞观六年")).toBeInTheDocument();
    expect(screen.getByText("楷书")).toBeInTheDocument();
    expect(screen.getByText("背景。")).toBeInTheDocument();
    expect(screen.getByText("碑立于贞观六年。")).toBeInTheDocument();
    expect(screen.queryByText("Regular script (Kaishu)")).not.toBeInTheDocument();
    expect(screen.queryByText("Translation unavailable")).not.toBeInTheDocument();
  });
});
