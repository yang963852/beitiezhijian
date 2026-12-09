/**
 * composition_date 展示规则（T13 §6.1 / T15 §3 / §7.1）。
 * 关键约束：raw 优先、精度不丢、绝不从旁支字段猜年份。
 */

import { describe, expect, it } from "vitest";
import {
  describeCompositionDate,
  formatCompositionDate,
  formatCompositionDateDetail,
  formatPersonLifeDates,
  formatPublishedDate,
} from "../src/lib/dates";

describe("describeCompositionDate", () => {
  it("uses the API projection and preserves the original historical label", () => {
    const date = { kind: "single", certainty: "documented", startYear: 758 };
    const projection = { kind: "certain" as const, start_year: 758, end_year: 758 };
    expect(formatCompositionDate(date, "zh", projection)).toBe("758 年");
    expect(formatCompositionDate({ ...date, original: "乾元元年" }, "zh", projection)).toBe(
      "乾元元年"
    );
    expect(
      formatCompositionDate({ kind: "era", eraLabel: "东晋" }, "zh", { kind: "dynasty" })
    ).toBe("东晋（仅朝代）");
  });

  it("keeps a disputed reading visible without asserting a year", () => {
    const date = { certainty: "disputed", original: "中平二年", note: "另有一说" };
    expect(formatCompositionDate(date, "zh", { kind: "unknown" })).toBe("中平二年 · 年代有争议");
    expect(formatCompositionDateDetail(date, "zh", { kind: "unknown" })).toBe("另有一说");
    expect(formatCompositionDate(date, "en")).toContain("Date disputed");
  });

  it("distinguishes publication from composition", () => {
    const date = { meaning: "publication", original: "1962年" };
    expect(formatCompositionDate(date, "zh", { kind: "unknown" })).toBe("待考 · 刊行年代 1962年");
  });

  it("classifies certain, approximate and range anchors", () => {
    expect(describeCompositionDate({ certainty: "certain", year: 185 }).kind).toBe("certain");
    expect(describeCompositionDate({ certainty: "approximate", year: 185 }).kind).toBe(
      "approximate"
    );
    const range = describeCompositionDate({
      certainty: "range",
      range_start: 185,
      range_end: 189,
    });
    expect(range.kind).toBe("range");
    expect(range.startYear).toBe(185);
    expect(range.endYear).toBe(189);
  });

  it("accepts a single open range boundary", () => {
    const info = describeCompositionDate({ certainty: "range", range_end: 189 });
    expect(info.kind).toBe("range");
    expect(info.startYear).toBeNull();
    expect(info.endYear).toBe(189);
  });

  it("does not swap an inverted range; falls back to era or unknown", () => {
    expect(
      describeCompositionDate({
        certainty: "range",
        range_start: 189,
        range_end: 185,
        era: "东汉",
      }).kind
    ).toBe("dynasty");
    expect(
      describeCompositionDate({ certainty: "range", range_start: 189, range_end: 185 }).kind
    ).toBe("unknown");
  });

  it("does not infer precision when certainty is missing or unrecognised", () => {
    expect(describeCompositionDate({ year: 185, era: "东汉" }).kind).toBe("dynasty");
    expect(describeCompositionDate({ certainty: "disputed", year: 185 }).kind).toBe("unknown");
  });

  it("rejects string, zero, non-integral and boolean years", () => {
    expect(describeCompositionDate({ certainty: "certain", year: "185" }).kind).toBe("unknown");
    expect(describeCompositionDate({ certainty: "certain", year: 0 }).kind).toBe("unknown");
    expect(describeCompositionDate({ certainty: "certain", year: 185.5 }).kind).toBe("unknown");
    expect(describeCompositionDate({ certainty: "certain", year: true }).kind).toBe("unknown");
  });

  it("uses era (not dynasty_id or raw) for the dynasty-only kind", () => {
    expect(describeCompositionDate({ raw: "东汉晚期" }).kind).toBe("unknown");
    expect(describeCompositionDate({ era: "东汉" }).kind).toBe("dynasty");
  });
});

describe("formatCompositionDate", () => {
  it("prefers raw and adds the approximate prefix only when missing", () => {
    expect(
      formatCompositionDate({ certainty: "approximate", year: 185, raw: "东汉185年" }, "zh")
    ).toBe("约 东汉185年");
    expect(
      formatCompositionDate({ certainty: "approximate", year: 185, raw: "约东汉185年" }, "zh")
    ).toBe("约东汉185年");
    expect(formatCompositionDate({ certainty: "certain", year: 185, raw: "东汉185年" }, "zh")).toBe(
      "东汉185年"
    );
  });

  it("constructs the minimal text when raw is missing", () => {
    expect(formatCompositionDate({ certainty: "certain", year: 185 }, "zh")).toBe("185 年");
    expect(formatCompositionDate({ certainty: "approximate", year: 185 }, "en")).toBe("c. 185");
    expect(formatCompositionDate({ era: "东汉" }, "zh")).toBe("东汉（仅朝代）");
    expect(formatCompositionDate({}, "zh")).toBe("待考");
    expect(formatCompositionDate({}, "en")).toBe("Uncertain");
  });

  it("formats ranges, open boundaries and BC years without negative signs", () => {
    expect(
      formatCompositionDate({ certainty: "range", range_start: 185, range_end: 189 }, "zh")
    ).toBe("185 年–189 年");
    expect(formatCompositionDate({ certainty: "range", range_start: 185 }, "zh")).toBe(
      "晚于 185 年"
    );
    expect(formatCompositionDate({ certainty: "range", range_end: 189 }, "en")).toBe("before 189");
    expect(formatCompositionDate({ certainty: "certain", year: -221 }, "zh")).toBe("公元前 221 年");
    expect(formatCompositionDate({ certainty: "certain", year: -221 }, "en")).toBe("221 BCE");
  });

  it("keeps raw and appends a structured range only when raw does not express it", () => {
    expect(
      formatCompositionDate(
        { certainty: "range", range_start: 185, range_end: 189, raw: "东汉" },
        "zh"
      )
    ).toBe("东汉（185 年–189 年）");
    expect(
      formatCompositionDate(
        { certainty: "range", range_start: 185, range_end: 189, raw: "185–189" },
        "zh"
      )
    ).toBe("185–189");
    // 年号中的“至”不是区间标记，仍应补足结构化区间。
    expect(
      formatCompositionDate(
        { certainty: "range", range_start: 185, range_end: 189, raw: "至元" },
        "zh"
      )
    ).toBe("至元（185 年–189 年）");
  });
});

describe("formatPublishedDate", () => {
  it("formats YYYY-MM-DD in UTC without shifting the day", () => {
    expect(formatPublishedDate("2026-12-01", "zh")).toBe("2026年12月1日");
    expect(formatPublishedDate("2026-12-01", "en")).toBe("December 1, 2026");
  });

  it("returns unrecognised input unchanged", () => {
    expect(formatPublishedDate("2026-12", "zh")).toBe("2026-12");
  });
});

describe("formatPersonLifeDates", () => {
  it("shows unknown when the block or both sides are missing", () => {
    expect(formatPersonLifeDates(null, "zh")).toBe("生卒待考");
    expect(formatPersonLifeDates({}, "en")).toBe("Life dates unknown");
    expect(
      formatPersonLifeDates({ birth: { kind: "unknown", raw: "生年待考" }, death: null }, "zh")
    ).toBe("生 生年待考");
  });

  it("formats certain, approximate and range estimates", () => {
    expect(
      formatPersonLifeDates(
        { birth: { kind: "certain", year: 1012 }, death: { kind: "certain", year: 1067 } },
        "zh"
      )
    ).toBe("生 1012 年；卒 1067 年");
    expect(
      formatPersonLifeDates(
        {
          birth: { kind: "approximate", year: 1012 },
          death: { kind: "range", year: 1060, end_year: 1067 },
        },
        "en"
      )
    ).toBe("b. c. 1012; d. 1060–1067");
  });

  it("marks one-sided estimates and BCE years without a negative sign", () => {
    expect(formatPersonLifeDates({ birth: { kind: "approximate", year: 1012 } }, "zh")).toBe(
      "生 约 1012 年"
    );
    expect(formatPersonLifeDates({ death: { kind: "certain", year: 1067 } }, "en")).toBe("d. 1067");
    expect(formatPersonLifeDates({ birth: { kind: "certain", year: -221 } }, "en")).toBe(
      "b. 221 BCE"
    );
  });

  it("falls back to raw when structured years are absent", () => {
    expect(
      formatPersonLifeDates(
        { birth: { kind: "range", year: null, end_year: null, raw: "约 1012" } },
        "zh"
      )
    ).toBe("生 约 1012");
  });

  it("prefers the original raw wording in Chinese but localizes it in English", () => {
    const dates = {
      birth: { kind: "certain" as const, year: 1082, raw: "元丰五年" },
      death: { kind: "certain" as const, year: 1101 },
    };
    expect(formatPersonLifeDates(dates, "zh")).toBe("生 元丰五年；卒 1101 年");
    expect(formatPersonLifeDates(dates, "en")).toBe("b. 1082; d. 1101");
  });
});

describe("formatCompositionDateDetail", () => {
  it("explains precision and anchors when raw exists", () => {
    expect(
      formatCompositionDateDetail({ certainty: "approximate", year: 185, raw: "东汉185年" }, "zh")
    ).toBe("约年：185 年");
    expect(
      formatCompositionDateDetail(
        { certainty: "range", range_start: 185, range_end: 189, raw: "东汉" },
        "zh"
      )
    ).toBe("区间：185 年–189 年");
    expect(formatCompositionDateDetail({ raw: "东汉晚期" }, "zh")).toBe("年代待考");
  });

  it("returns null when raw is absent", () => {
    expect(formatCompositionDateDetail({ certainty: "certain", year: 185 }, "zh")).toBeNull();
  });
});
