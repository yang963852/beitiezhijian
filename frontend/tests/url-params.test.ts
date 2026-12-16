/**
 * URL parameter primitives: parsing, cleaning, compacting and page reset rules.
 */

import { describe, expect, it } from "vitest";
import {
  cleanListParams,
  compactParams,
  PLACES_PARAM_SPEC,
  placesQueryParams,
  readListParams,
  WORKS_PARAM_SPEC,
  type PlacesParams,
  type WorksParams,
} from "../src/lib/url-params";

function params(search: string): URLSearchParams {
  return new URLSearchParams(search);
}

describe("readListParams", () => {
  it.each(["certain", "approximate", "range", "dynasty", "unknown"])(
    "accepts the API date kind %s",
    (kind) => {
      expect(readListParams(params(`date_kind=${kind}`), WORKS_PARAM_SPEC)).toEqual({
        date_kind: kind,
      });
    }
  );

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
      params("category=xxx&date_kind=other&page=0&dynasty=tang&tag=keep&q=%E7%9F%B3%E9%97%A8"),
      WORKS_PARAM_SPEC
    );
    expect(cleaned.toString()).toBe("dynasty=tang&tag=keep&q=%E7%9F%B3%E9%97%A8");
    expect(cleanListParams(cleaned, WORKS_PARAM_SPEC).toString()).toBe(cleaned.toString());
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

describe("PLACES_PARAM_SPEC", () => {
  it("does not move incomplete map bounds to the equator or prime meridian", () => {
    for (const raw of [",30,110,35", "108,%20,110,35", "108,,110,35"]) {
      const search = params(`bounds=${raw}&place=p1`);
      expect(readListParams(search, PLACES_PARAM_SPEC).bounds).toBeUndefined();
      expect(cleanListParams(search, PLACES_PARAM_SPEC).toString()).toBe("place=p1");
    }
    expect(readListParams(params("bounds=0,0,10,10"), PLACES_PARAM_SPEC).bounds).toEqual([
      0, 0, 10, 10,
    ]);
  });

  it("parses a valid bounds tuple and rejects invalid ones", () => {
    const valid = readListParams<PlacesParams>(
      params("bounds=108,30,110,35&place=p1"),
      PLACES_PARAM_SPEC
    );
    expect(valid.bounds).toEqual([108, 30, 110, 35]);
    expect(valid.place).toBe("p1");

    for (const raw of [
      "bounds=108,30,110",
      "bounds=108,30,110,abc",
      "bounds=181,30,110,35",
      "bounds=110,30,108,35",
      "bounds=108,36,110,35",
    ]) {
      expect(readListParams<PlacesParams>(params(raw), PLACES_PARAM_SPEC).bounds).toBeUndefined();
    }
  });

  it("cleans retired visit filters and invalid bounds while preserving other filters", () => {
    const cleaned = cleanListParams<PlacesParams>(
      params(
        "province=%E9%99%95%E8%A5%BF&bounds=1,2,3&city=xian&kind=institution&q=stone&tag=keep"
      ),
      PLACES_PARAM_SPEC
    );
    expect(cleaned.toString()).toBe("province=%E9%99%95%E8%A5%BF&tag=keep");
  });

  it("builds API params without place and expands bounds", () => {
    const result = placesQueryParams({
      country: "JP",
      object_type: "rubbing",
      place: "p1",
      bounds: [108, 30, 110, 35],
    });
    expect(result).toEqual({
      province: "overseas",
      west: 108,
      south: 30,
      east: 110,
      north: 35,
    });
  });
});
