/**
 * WorkCard 共享作品预览（T45）：双语标题、raw 优先年代、
 * 中性实物统计、正确详情链接与键盘可达性。
 */

import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { WorkCard } from "../src/components/WorkCard";
import { enStrings } from "../src/i18n/en";
import { zhStrings } from "../src/i18n/zh";
import { LocaleContext, type Locale } from "../src/i18n/use-locale";
import type { WorkSummary } from "../src/api/client";

const baseWork: WorkSummary = {
  id: "cao-quan-bei",
  title_zh: "曹全碑",
  title_en: "Cao Quan Bei",
  study_category: "bei",
  dynasty_id: "eastern-han",
  dynasty_qualifier: null,
  composition_date: { certainty: "certain", year: 185, raw: "东汉中平二年" },
  script: "隶书",
  object_count: 3,
  surviving_object_count: 2,
  collections: [],
};

function Wrapper({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <LocaleContext.Provider
      value={{ locale, t: locale === "zh" ? zhStrings : enStrings, setLocale: () => {} }}
    >
      <MemoryRouter>{children}</MemoryRouter>
    </LocaleContext.Provider>
  );
}

function renderCard(
  overrides: Partial<WorkSummary> = {},
  props: Partial<React.ComponentProps<typeof WorkCard>> = {},
  locale: Locale = "zh"
) {
  return render(
    <Wrapper locale={locale}>
      <WorkCard work={{ ...baseWork, ...overrides }} locale={locale} {...props} />
    </Wrapper>
  );
}

describe("WorkCard", () => {
  it("renders only the Chinese title on the Chinese page", () => {
    renderCard();
    expect(screen.getByText("曹全碑")).toBeInTheDocument();
    expect(screen.queryByText("Cao Quan Bei")).not.toBeInTheDocument();
  });

  it("renders only the English title on the English page", () => {
    renderCard({}, {}, "en");
    expect(screen.getByText("Cao Quan Bei")).toBeInTheDocument();
    expect(screen.queryByText("曹全碑")).not.toBeInTheDocument();
  });

  it("falls back to the pinyin slug when the English title is missing", () => {
    renderCard({ title_en: null }, {}, "en");
    expect(screen.getByText("Cao Quan Bei")).toBeInTheDocument();
    expect(screen.queryByText("曹全碑")).not.toBeInTheDocument();
  });

  it("does not render an empty English line when title_en is null", () => {
    const { container } = renderCard({ title_en: null });
    expect(container.querySelector('[lang="en"]')).toBeNull();
  });

  it("does not guess a category when the source value is unrecognized", () => {
    renderCard({ study_category: "unknown" }, { showCategory: true });
    expect(screen.queryByText("帖")).not.toBeInTheDocument();
    expect(screen.queryByText("碑")).not.toBeInTheDocument();
  });

  it("shows neutral object statistics without claiming an original stele", () => {
    renderCard();
    expect(screen.getByText(/现存 2\/3/)).toBeInTheDocument();
    expect(screen.queryByText(/原石/)).not.toBeInTheDocument();
  });

  it("omits the statistics segment when the work has zero objects", () => {
    renderCard({ object_count: 0, surviving_object_count: 0 });
    expect(screen.queryByText(/现存/)).not.toBeInTheDocument();
  });

  it("shows the raw date only when showDate is enabled", () => {
    const { rerender } = renderCard({}, { showDate: true });
    expect(screen.getByText(/东汉中平二年/)).toBeInTheDocument();

    rerender(
      <Wrapper locale="zh">
        <WorkCard work={baseWork} locale="zh" />
      </Wrapper>
    );
    expect(screen.queryByText(/东汉中平二年/)).not.toBeInTheDocument();
  });

  it("keeps the script and statistics visible for a long title", () => {
    renderCard({
      title_zh: "大唐故三藏玄奘法师行状并序碑铭之特别长的中文标题",
      title_en: "A very long English title that must not hide the metadata line",
    });
    expect(screen.getByText(/隶书/)).toBeInTheDocument();
    expect(screen.getByText(/现存 2\/3/)).toBeInTheDocument();
  });

  it("links the whole card to the work detail and is keyboard focusable", async () => {
    renderCard();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/works/cao-quan-bei");

    await userEvent.tab();
    expect(link).toHaveFocus();
  });

  it("renders the optional CJK index label as decoration", () => {
    renderCard({}, { indexLabel: "十二" });
    const label = screen.getByText("十二");
    expect(label).toHaveAttribute("aria-hidden");
  });

  it("uses English date wording under the English locale", () => {
    renderCard(
      { composition_date: { certainty: "approximate", year: 185 } },
      { showDate: true },
      "en"
    );
    expect(screen.getByText(/c\. 185/)).toBeInTheDocument();
  });
});
