/**
 * 地点详情（T48）：coords_state 不得把二手来源显示为已核实；
 * 无坐标不提供地图链接；coordinate_meta 原样展开，馆藏实物显示类型与存世。
 */

import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlaceDetailPage } from "../src/pages/PlaceDetailPage";
import { LocaleProvider } from "../src/i18n";

const basePlace = {
  id: "p1",
  name_zh: "西安碑林博物馆",
  name_en: "Xi'an Beilin Museum",
  kind: "institution",
  province: "陕西",
  city: "西安",
  historical_name: null,
  longitude: 108.95,
  latitude: 34.24,
  object_count: 1,
  coords_state: "institution",
  coordinate_meta: {
    verification: "institution",
    crs: "WGS84",
    sourceRefs: ["src-1"],
  },
  notes_zh: [],
  notes_en: [],
  objects: [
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
      collection_place: null,
    },
  ],
  sources: [],
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(place: unknown = basePlace) {
  return vi.fn((url: string) => {
    if (url.includes("/api/places/p1")) return Promise.resolve(jsonResponse(place));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/places/p1"]}>
          <Routes>
            <Route path="/places/:placeId" element={<PlaceDetailPage />} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PlaceDetailPage", () => {
  it("shows institution verification, metadata and a map link", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByText("机构核实")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /在地图中查看/ })).toHaveAttribute(
      "href",
      "/?place=p1"
    );
    expect(screen.getByText(/WGS84/)).toBeInTheDocument();
    expect(screen.getByText(/sourceRefs/)).toBeInTheDocument();
  });

  it("does not render secondary evidence as institution-verified", async () => {
    vi.stubGlobal("fetch", mockApi({ ...basePlace, coords_state: "secondary" }));
    renderPage();

    expect(await screen.findByText("二手来源")).toBeInTheDocument();
    expect(screen.queryByText("机构核实")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /在地图中查看/ })).toBeInTheDocument();
  });

  it("handles a place without coordinates without offering the map", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi({
        ...basePlace,
        longitude: null,
        latitude: null,
        coords_state: "unknown",
        coordinate_meta: null,
      })
    );
    renderPage();

    expect(await screen.findByText(/坐标信息：无坐标/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /在地图中查看/ })).not.toBeInTheDocument();
  });

  it("links to the works search filtered by this place", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByRole("link", { name: /查看该地点相关作品/ })).toHaveAttribute(
      "href",
      "/works?place=p1"
    );
  });

  it("lists objects with type, survival and collection status", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByText("拓本 · 存世 · 现藏")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /曹全碑拓本/ })).toHaveAttribute("href", "/objects/o1");
  });

  it("labels last-known holdings without claiming they are current", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi({
        ...basePlace,
        objects: [{ ...basePlace.objects[0], collection_kind: "last-known" }],
      })
    );
    renderPage();

    expect(await screen.findByText("拓本 · 存世 · 最后著录地点")).toBeInTheDocument();
    expect(screen.queryByText(/· 现藏$/)).not.toBeInTheDocument();
  });
});
