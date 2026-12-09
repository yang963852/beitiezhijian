/**
 * 实物详情（T48）：所属作品、现藏地点、坐标核实状态与地图入口；
 * 历史/事件地点与现藏地点分开呈现；未知坐标不产生地图链接。
 */

import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectDetailPage } from "../src/pages/ObjectDetailPage";
import { LocaleProvider } from "../src/i18n";

const work = {
  id: "w1",
  title_zh: "曹全碑",
  title_en: "Cao Quan Bei",
};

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
  coords_state: "secondary",
};

const objectDetail = {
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
  dimensions_raw: null,
  dimensions_note: null,
  collection_note_zh: null,
  collection_note_en: null,
  provenance_events: [
    {
      id: "e1",
      type: "出土",
      date: {},
      place_id: "p2",
      place_wording: "郃阳",
      short_label: "明万历出土",
      summary_zh: "出土于郃阳",
      summary_en: null,
      certainty: "documented",
      sources: [],
    },
  ],
  relationships: [],
  media: [],
  claims: [],
  review_state: "reviewed",
  notes_zh: [],
  notes_en: [],
  sources: [],
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(detail: unknown = objectDetail) {
  return vi.fn((url: string) => {
    if (url.includes("/api/objects/o1")) return Promise.resolve(jsonResponse(detail));
    if (url.includes("/api/works/w1")) return Promise.resolve(jsonResponse(work));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/objects/o1"]}>
          <Routes>
            <Route path="/objects/:objectId" element={<ObjectDetailPage />} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ObjectDetailPage", () => {
  it("links to the parent work with its title", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const link = await screen.findByRole("link", { name: "曹全碑" });
    expect(link).toHaveAttribute("href", "/works/w1");
  });

  it("shows the collection place, coordinate state and map link", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    expect(await screen.findByRole("link", { name: "西安碑林博物馆" })).toHaveAttribute(
      "href",
      "/places/p1"
    );
    expect(screen.getByText("二手来源")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /在地图中查看/ })).toHaveAttribute(
      "href",
      "/?place=p1"
    );
  });

  it("labels provenance-event places separately from the current collection", async () => {
    vi.stubGlobal("fetch", mockApi());
    renderPage();

    const eventLink = await screen.findByRole("link", { name: "郃阳" });
    expect(eventLink).toHaveAttribute("href", "/places/p2");
    expect(screen.getByText(/历史流传地点/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "西安碑林博物馆" })).toBeInTheDocument();
  });

  it("does not call a last-known place the current collection", async () => {
    vi.stubGlobal(
      "fetch",
      mockApi({
        ...objectDetail,
        collection_kind: "last-known",
        collection_place: {
          ...place,
          longitude: null,
          latitude: null,
          coords_state: "unknown",
        },
      })
    );
    renderPage();

    expect(await screen.findByText("最后著录地点")).toBeInTheDocument();
    expect(screen.queryByText("现藏")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /在地图中查看/ })).not.toBeInTheDocument();
  });

  it("keeps the object readable when the parent work request fails", async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/objects/o1")) return Promise.resolve(jsonResponse(objectDetail));
      if (url.includes("/api/works/w1")) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "work outage" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("heading", { name: "曹全碑拓本" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "所属作品" })).toHaveAttribute("href", "/works/w1");
  });

  it("does not offer a map link when coordinates are unknown", async () => {
    const unknownPlace = {
      ...place,
      longitude: null,
      latitude: null,
      coords_state: "unknown",
    };
    vi.stubGlobal("fetch", mockApi({ ...objectDetail, collection_place: unknownPlace }));
    renderPage();

    expect(await screen.findByText("无坐标")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /在地图中查看/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "西安碑林博物馆" })).toHaveAttribute(
      "href",
      "/places/p1"
    );
  });

  it("does not offer a map link when the collection assertion is unknown", async () => {
    vi.stubGlobal("fetch", mockApi({ ...objectDetail, collection_kind: "unknown" }));
    renderPage();

    expect(await screen.findByText("馆藏待考")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /在地图中查看/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "西安碑林博物馆" })).toHaveAttribute(
      "href",
      "/places/p1"
    );
  });

  it("renders no place or map link when there is no collection place", async () => {
    vi.stubGlobal("fetch", mockApi({ ...objectDetail, collection_place: null }));
    renderPage();

    expect(await screen.findByRole("link", { name: "曹全碑" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /在地图中查看/ })).not.toBeInTheDocument();
    expect(screen.queryByText("现藏")).not.toBeInTheDocument();
  });
});
