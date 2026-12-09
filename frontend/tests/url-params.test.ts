/**
 * URL parameter primitives: parsing, cleaning, compacting and page reset rules.
 */

import { describe, expect, it } from "vitest";
import {
  cleanListParams,
  compactParams,
  isListParamsClean,
  readListParams,
  WORKS_PARAM_SPEC,
  type WorksParams,
} from "../src/lib/url-params";

function params(search: string): URLSearchParams {
  return new URLSearchParams(search);
}

describe("readListParams", () => {
  it("parses valid values and drops empty ones", () => {
    const values = readListParams<WorksParams>(
      params("dynasty=tang&category=bei&q=&person=p1&page=2&limit=50"),
      WORKS_PARAM_SPEC
    );
    expect(values).toEqual({ dynasty: "tang", category: "bei", person: "p1", page: 2, limit: 50 });
  });

  it("drops invalid enum and numeric values", () => {
    const values = readListParams<WorksParams>(
      params("category=xxx&page=0&limit=9999&dynasty=tang"),
      WORKS_PARAM_SPEC
    );
    expect(values).toEqual({ dynasty: "tang" });
  });
});

describe("cleanListParams", () => {
  it("removes invalid known keys and preserves unknown keys in order", () => {
    const cleaned = cleanListParams<WorksParams>(
      params("category=xxx&page=0&dynasty=tang&tag=keep&q=%E7%9F%B3%E9%97%A8"),
      WORKS_PARAM_SPEC
    );
    expect(cleaned.toString()).toBe("dynasty=tang&tag=keep&q=%E7%9F%B3%E9%97%A8");
    expect(isListParamsClean(cleaned, WORKS_PARAM_SPEC)).toBe(true);
  });

  it("treats an all-invalid known query as clean after removal", () => {
    const cleaned = cleanListParams<WorksParams>(params("category=xxx&page=-1"), WORKS_PARAM_SPEC);
    expect(cleaned.toString()).toBe("");
  });
});

describe("compactParams", () => {
  it("keeps spec order and drops undefined", () => {
    const values: WorksParams = { dynasty: "tang", category: "bei", page: 2 };
    expect(Object.keys(compactParams(values))).toEqual(["dynasty", "category", "page"]);
  });
});
