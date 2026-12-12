/**
 * 编年共享纯函数（T50/T51）：年份窗口、服务端派生块与本地回退。
 */

import { describe, expect, it } from "vitest";
import {
  CHRONOLOGY_WINDOW_RADIUS,
  chronologyLocation,
  chronologyWindowQuery,
  windowAroundYear,
  workChronology,
} from "../src/lib/chronology";

describe("windowAroundYear", () => {
  it("builds a closed window around the target year", () => {
    expect(CHRONOLOGY_WINDOW_RADIUS).toBe(25);
    expect(windowAroundYear(779)).toEqual({ start: 754, end: 804 });
    expect(windowAroundYear(-221)).toEqual({ start: -246, end: -196 });
  });

  it("returns no API window when the URL has no year", () => {
    expect(chronologyWindowQuery(undefined)).toEqual({});
    expect(chronologyWindowQuery(779)).toEqual({
      year_start: 754,
      year_end: 804,
    });
  });
  it("keeps the requested radius across the BCE boundary without a year zero", () => {
    expect(windowAroundYear(5, 5)).toEqual({ start: -1, end: 10 });
    expect(windowAroundYear(-1, 5)).toEqual({ start: -6, end: 5 });
  });
});

describe("workChronology", () => {
  it("uses the server-derived block when present", () => {
    expect(
      workChronology({
        chronology: { kind: "certain", start_year: 185, end_year: 185 },
        composition_date: { certainty: "unknown" },
      })
    ).toEqual({
      kind: "certain",
      startYear: 185,
      endYear: 185,
      anchorYear: 185,
      numeric: true,
    });
  });

  it("keeps range spans and uses the first available boundary as anchor", () => {
    expect(
      workChronology({
        chronology: { kind: "range", start_year: null, end_year: 800 },
      })
    ).toMatchObject({ kind: "range", anchorYear: 800, numeric: true });
    expect(
      workChronology({
        chronology: { kind: "range", start_year: 700, end_year: 750 },
      })
    ).toMatchObject({ anchorYear: 700 });
  });

  it("never invents an axis position for dynasty or unknown", () => {
    expect(
      workChronology({ chronology: { kind: "dynasty", start_year: null, end_year: null } })
    ).toMatchObject({ kind: "dynasty", anchorYear: null, numeric: false });
    expect(
      workChronology({ chronology: { kind: "unknown", start_year: null, end_year: null } })
    ).toMatchObject({ kind: "unknown", anchorYear: null, numeric: false });
  });

  it("does not treat a range boundary or BCE as a year anchor link", () => {
    expect(
      chronologyLocation({
        chronology: { kind: "range", start_year: 700, end_year: 750 },
        dynasty_id: "tang",
      })
    ).toEqual({
      to: "/chronology?dynasty=tang",
      kind: "dynasty",
      year: null,
    });
    expect(
      chronologyLocation({
        chronology: { kind: "certain", start_year: -221, end_year: -221 },
        dynasty_id: "qin",
      })
    ).toEqual({
      to: "/chronology?dynasty=qin",
      kind: "dynasty",
      year: null,
    });
  });

  it("links exact and approximate years to the chronology page", () => {
    expect(
      chronologyLocation({
        id: "jiuchenggong",
        chronology: { kind: "certain", start_year: 779, end_year: 779 },
        dynasty_id: "tang",
      })
    ).toEqual({
      to: "/chronology?year=779#work-jiuchenggong",
      kind: "year",
      year: 779,
    });
    expect(
      chronologyLocation({
        composition_date: { certainty: "approximate", year: 185 },
        dynasty_id: "eastern-han",
      })
    ).toMatchObject({ to: "/chronology?year=185", kind: "year", year: 185 });
  });

  it("falls back to dynasty positioning and never invents a year", () => {
    expect(
      chronologyLocation({
        chronology: { kind: "unknown", start_year: null, end_year: null },
        dynasty_id: "eastern-han",
      })
    ).toMatchObject({ to: "/chronology?dynasty=eastern-han", kind: "dynasty" });
    expect(chronologyLocation({ chronology: { kind: "dynasty" } })).toBeNull();
  });

  it("falls back to the same T15 rules when the block is absent", () => {
    expect(
      workChronology({
        composition_date: { certainty: "approximate", year: 185, raw: "约 185" },
      })
    ).toMatchObject({ kind: "approximate", anchorYear: 185, numeric: true });
    expect(workChronology({ composition_date: { era: "东汉" } })).toMatchObject({
      kind: "dynasty",
      anchorYear: null,
      numeric: false,
    });
    expect(workChronology({ composition_date: {} })).toMatchObject({
      kind: "unknown",
      anchorYear: null,
      numeric: false,
    });
  });
});
