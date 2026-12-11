/** T35：双栏地图页、地图容器非零结构、窄屏列表折叠。 */

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { MapPage } from "../src/pages/MapPage";
import type { MapAdapter, MapCallbacks } from "../src/features/map/types";

const detail = {
  id: "p1",
  name_zh: "西安碑林博物馆",
  name_en: "Xi'an Beilin Museum",
  kind: "institution",
  province: "陕西",
  city: "西安",
  longitude: 108.95,
  latitude: 34.23,
  object_count: 2,
  coords_state: "secondary",
  objects: [
    {
      id: "o1",
      work_id: "w1",
      object_type: "rubbing",
      title_zh: "曹全碑拓本",
      survival_status: "surviving",
      collection_kind: "collection-institution",
      production_date: {},
    },
    {
      id: "o2",
      work_id: "w2",
      object_type: "rubbing",
      title_zh: "多宝塔碑拓本",
      survival_status: "surviving",
      collection_kind: "collection-institution",
      production_date: {},
    },
  ],
};

const detailNoCoords = {
  ...detail,
  id: "p2",
  name_zh: "无坐标遗址",
  name_en: null,
  longitude: null,
  latitude: null,
  coords_state: "unknown",
  objects: [
    {
      id: "o3",
      work_id: "w3",
      object_type: "fragment",
      title_zh: "残石拓片",
      survival_status: "surviving",
      collection_kind: "unknown",
      production_date: {},
    },
  ],
};

const regions = {
  provinces: ["陕西"],
  cities: { 陕西: ["西安"] },
};

const places = [
  {
    id: "p1",
    name_zh: "西安碑林博物馆",
    name_en: "Xi'an Beilin Museum",
    kind: "institution",
    province: "陕西",
    city: "西安",
    longitude: 108.95,
    latitude: 34.23,
    object_count: 2,
    coords_state: "secondary",
  },
  {
    id: "p2",
    name_zh: "无坐标遗址",
    name_en: null,
    kind: "historical-site",
    province: "陕西",
    city: null,
    longitude: null,
    latitude: null,
    object_count: 0,
    coords_state: "unknown",
  },
];

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      back
    </button>
  );
}

function renderPage(
  initialEntries: string[] = ["/"],
  mapOptions?: {
    mapConfigured?: boolean;
    mapAdapterFactory?: () => MapAdapter;
  }
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <MapPage {...mapOptions} />
          <LocationProbe />
          <BackButton />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

function mockMapApi(options: { detail404?: boolean } = {}) {
  return vi.fn((url: string) => {
    if (url.includes("/api/regions")) return Promise.resolve(jsonResponse(regions));
    if (url === "/api/places/p1/objects") return Promise.resolve(jsonResponse(detail.objects));
    if (/\/api\/places\/[^?]+/.test(url)) {
      if (options.detail404) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "place missing not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/api/places/p2")) return Promise.resolve(jsonResponse(detailNoCoords));
      return Promise.resolve(jsonResponse(detail));
    }
    if (url.includes("/api/places")) return Promise.resolve(jsonResponse(places));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
}

function locationSearch(): string {
  const text = screen.getByTestId("location").textContent ?? "";
  const index = text.indexOf("?");
  return index === -1 ? "" : text.slice(index + 1);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete (navigator as { geolocation?: unknown }).geolocation;
});

function stubGeolocation(
  getCurrentPosition: (
    success: (position: unknown) => void,
    error: (error: unknown) => void
  ) => void
) {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition },
  });
}

function successPosition(longitude: number, latitude: number) {
  return { coords: { longitude, latitude } };
}

describe("MapPage layout", () => {
  it("renders the map and list as two columns with a works entry", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage();

    expect(await screen.findByText("西安碑林博物馆")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "天地图" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "访碑" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "收藏地点" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /碑帖作品/ })).toHaveAttribute("href", "/works");
    expect(screen.getByTestId("atlas-map")).toBeInTheDocument();
  });

  it("collapses and expands the list on narrow screens without losing the toggle", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage();
    await screen.findByText("西安碑林博物馆");

    const toggle = screen.getByRole("button", { name: "收起地点列表" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(toggle);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "展开地点列表" })).toHaveAttribute(
        "aria-expanded",
        "false"
      );
      expect(document.getElementById("place-list")?.className).toContain("hidden");
    });
  });

  it("translates province codes without changing URL values or inventing cities", async () => {
    const api = mockMapApi();
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("/api/regions")
        ? Promise.resolve(jsonResponse({ provinces: ["shaanxi", "shanxi"], cities: {} }))
        : api(url)
    );
    renderPage(["/?province=shaanxi"]);
    expect(await screen.findByRole("option", { name: "陕西" })).toHaveValue("shaanxi");
    expect(screen.getByRole("option", { name: "山西" })).toHaveValue("shanxi");
    expect(screen.getByLabelText("城市")).toBeDisabled();
    expect(screen.getByText("暂无城市资料")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("province=shaanxi");
  });

  it("cascades province and city options and shows object counts", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?province=%E9%99%95%E8%A5%BF"]);

    expect(await screen.findByText("西安碑林博物馆")).toBeInTheDocument();
    expect(screen.getByLabelText("省份")).toHaveValue("陕西");
    const citySelect = screen.getByLabelText("城市");
    expect(citySelect).not.toBeDisabled();
    expect(screen.getByRole("option", { name: "西安" })).toBeInTheDocument();
    expect(screen.getByText("2 件实物")).toBeInTheDocument();
    expect(screen.getByText("无坐标")).toBeInTheDocument();
  });

  it("clears the city when the province changes and keeps other filters", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?province=%E9%99%95%E8%A5%BF&city=%E8%A5%BF%E5%AE%89&q=%E7%A2%91"]);

    await screen.findByRole("heading", { name: "西安的碑帖" });
    await userEvent.selectOptions(screen.getByLabelText("省份"), "");

    await waitFor(() => {
      const params = new URLSearchParams(locationSearch());
      expect(params.get("province")).toBeNull();
      expect(params.get("city")).toBeNull();
      expect(params.get("q")).toBe("碑");
      expect(screen.getByLabelText("城市")).toBeDisabled();
    });
  });

  it("clears only the city and keeps the province", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?province=%E9%99%95%E8%A5%BF&city=%E8%A5%BF%E5%AE%89"]);

    await screen.findByRole("heading", { name: "西安的碑帖" });
    await userEvent.selectOptions(screen.getByLabelText("城市"), "");

    await waitFor(() => {
      const params = new URLSearchParams(locationSearch());
      expect(params.get("province")).toBe("陕西");
      expect(params.get("city")).toBeNull();
    });
  });

  it("shows linked holdings in place of museum names when a city is selected", async () => {
    const api = mockMapApi();
    vi.stubGlobal("fetch", api);
    renderPage(["/?province=%E9%99%95%E8%A5%BF"]);

    await screen.findByText("西安碑林博物馆");
    expect(api).not.toHaveBeenCalledWith("/api/places/p1/objects", expect.anything());
    await userEvent.selectOptions(screen.getByLabelText("城市"), "西安");

    expect(await screen.findByRole("link", { name: "曹全碑拓本" })).toHaveAttribute(
      "href",
      "/objects/o1"
    );
    expect(screen.getByRole("link", { name: "多宝塔碑拓本" })).toHaveAttribute(
      "href",
      "/objects/o2"
    );
    expect(screen.queryByText("西安碑林博物馆")).not.toBeInTheDocument();
    expect(new URLSearchParams(locationSearch()).get("city")).toBe("西安");
  });

  it("restores a selected place from a deep link and shows its holdings", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?place=p1"]);

    expect(await screen.findByRole("heading", { name: "西安碑林博物馆" })).toBeInTheDocument();
    expect(screen.getByText("曹全碑拓本")).toBeInTheDocument();
    expect(screen.getAllByText("2 件实物")).toHaveLength(2);
    expect(screen.getByRole("region", { name: "已选地点" })).toBeInTheDocument();
  });

  it("selects a place from the list, writes place to the URL and previews holdings", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage();

    await screen.findByText("西安碑林博物馆");
    await userEvent.click(screen.getByRole("button", { name: /西安碑林博物馆/ }));

    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("place")).toBe("p1");
      expect(screen.getByRole("region", { name: "已选地点" })).toBeInTheDocument();
      expect(screen.getByText("曹全碑拓本")).toBeInTheDocument();
      // 列表行与预览显示同一 object_count（fixture 中均为 2）。
      expect(screen.getAllByText("2 件实物")).toHaveLength(2);
    });
  });

  it("focuses on list click but not on marker click", async () => {
    let callbacks: MapCallbacks | null = null;
    const adapter: MapAdapter = {
      mount: vi.fn((_container, nextCallbacks: MapCallbacks) => {
        callbacks = nextCallbacks;
        return Promise.resolve();
      }),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/"], { mapConfigured: true, mapAdapterFactory: factory });

    await screen.findByText("西安碑林博物馆");
    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: /西安碑林博物馆/ }));
    expect(adapter.focus).toHaveBeenCalledWith("p1");

    const focusCalls = adapter.focus.mock.calls.length;
    await act(async () => {
      callbacks?.onMarkerClick("p2");
    });
    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("place")).toBe("p2");
    });
    expect(adapter.focus).toHaveBeenCalledTimes(focusCalls);
  });

  it("selection uses replace history and back does not re-focus or loop", async () => {
    const adapter: MapAdapter = {
      mount: vi.fn().mockResolvedValue(undefined),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/", "/?province=%E9%99%95%E8%A5%BF"], {
      mapConfigured: true,
      mapAdapterFactory: factory,
    });

    await screen.findByText("西安碑林博物馆");
    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: /西安碑林博物馆/ }));
    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("place")).toBe("p1");
    });
    const focusCalls = adapter.focus.mock.calls.length;

    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("place")).toBeNull();
    });
    expect(adapter.focus).toHaveBeenCalledTimes(focusCalls);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("applies a geolocation result to the adapter and resets after a late result", async () => {
    let callbacks: MapCallbacks | null = null;
    const adapter: MapAdapter = {
      mount: vi.fn((_container, nextCallbacks: MapCallbacks) => {
        callbacks = nextCallbacks;
        return Promise.resolve();
      }),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);
    let resolvePosition: ((value: unknown) => void) | undefined;
    const getCurrentPosition = vi.fn((success: (value: unknown) => void) => {
      resolvePosition = success;
    });
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/"], { mapConfigured: true, mapAdapterFactory: factory });

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
    // 成功率先生效：只移动视野，不写 URL。
    await act(async () => {
      resolvePosition?.(successPosition(108.9, 34.3));
    });
    await waitFor(() => expect(adapter.setView).toHaveBeenCalledWith(108.9, 34.3, 9));
    expect(new URLSearchParams(locationSearch()).get("province")).toBeNull();

    // 第二次：定位挂起时改变筛选，迟到结果被丢弃且按钮复位。
    getCurrentPosition.mockImplementation((success: (value: unknown) => void) => {
      resolvePosition = success;
    });
    await userEvent.click(screen.getByRole("button", { name: "定位我的位置" }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(2));
    await screen.findByRole("option", { name: "陕西" });
    await userEvent.selectOptions(screen.getByLabelText("省份"), "陕西");
    const setViewCalls = adapter.setView.mock.calls.length;
    await act(async () => {
      resolvePosition?.(successPosition(121.5, 31.2));
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "定位我的位置" })).toBeEnabled();
    });
    expect(adapter.setView.mock.calls.length).toBe(setViewCalls);
    expect(new URLSearchParams(locationSearch()).get("province")).toBe("陕西");
    expect(callbacks).not.toBeNull();
  });

  it("keeps the previous selection while a late response for A arrives after B", async () => {
    let resolveP1: ((value: Response) => void) | undefined;
    const delayedP1 = new Promise<Response>((resolve) => {
      resolveP1 = resolve;
    });
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/regions")) return Promise.resolve(jsonResponse(regions));
      if (url.includes("/api/places/p1")) return delayedP1;
      if (url.includes("/api/places/p2")) return Promise.resolve(jsonResponse(detailNoCoords));
      if (url.includes("/api/places")) return Promise.resolve(jsonResponse(places));
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    await screen.findByText("西安碑林博物馆");
    await userEvent.click(screen.getByRole("button", { name: /西安碑林博物馆/ }));
    await userEvent.click(screen.getByRole("button", { name: /无坐标遗址/ }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "无坐标遗址" })).toBeInTheDocument();
      expect(screen.getByText("残石拓片")).toBeInTheDocument();
    });

    resolveP1?.(
      new Response(JSON.stringify(detail), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "无坐标遗址" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "西安碑林博物馆" })).not.toBeInTheDocument();
    });
  });

  it("keeps the list usable for an invalid place id and lets the user close the preview", async () => {
    vi.stubGlobal("fetch", mockMapApi({ detail404: true }));
    renderPage(["/?place=missing"]);

    expect(await screen.findByText("未找到该记录")).toBeInTheDocument();
    expect(screen.getByText("西安碑林博物馆")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "关闭预览" }));

    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("place")).toBeNull();
    });
  });

  it("restores a valid last province/city with replace when the URL has no map intent", async () => {
    localStorage.setItem("beitie.map.region", JSON.stringify({ province: "陕西", city: "西安" }));
    const getCurrentPosition = vi.fn();
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/"]);

    await waitFor(() => {
      const params = new URLSearchParams(locationSearch());
      expect(params.get("province")).toBe("陕西");
      expect(params.get("city")).toBe("西安");
      expect(getCurrentPosition).not.toHaveBeenCalled();
    });
  });

  it("moves the view only for a successful geolocation and never writes coordinates", async () => {
    const getCurrentPosition = vi.fn((success: (position: unknown) => void) => {
      success(successPosition(108.9, 34.3));
    });
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/"]);

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      const search = locationSearch();
      expect(search).not.toContain("108.9");
      expect(search).not.toContain("34.3");
      expect(new URLSearchParams(search).get("province")).toBeNull();
      expect(new URLSearchParams(search).get("city")).toBeNull();
      expect(new URLSearchParams(search).get("bounds")).toBeNull();
    });
    expect(JSON.stringify(localStorage)).not.toContain("108.9");
  });

  it("records a refused automatic location and lets the user retry manually", async () => {
    const getCurrentPosition = vi.fn((_success, error: (value: unknown) => void) => {
      error({ code: 1 });
    });
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/"]);

    await waitFor(() => expect(localStorage.getItem("beitie.map.geolocation")).toBe("denied"));
    await userEvent.click(screen.getByRole("button", { name: "定位我的位置" }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(2));
  });

  it("does not auto-locate when the URL already has map intent", async () => {
    const getCurrentPosition = vi.fn();
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?province=%E9%99%95%E8%A5%BF"]);

    await screen.findByText("西安碑林博物馆");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("only queries when the user confirms Search this area, and clears back", async () => {
    let callbacks: MapCallbacks | null = null;
    const adapter: MapAdapter = {
      mount: vi.fn((_container, nextCallbacks: MapCallbacks) => {
        callbacks = nextCallbacks;
        return Promise.resolve();
      }),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);
    const fetchMock = mockMapApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/"], { mapConfigured: true, mapAdapterFactory: factory });

    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalled());
    const placesCalls = () =>
      fetchMock.mock.calls.filter(([url]) => {
        const value = String(url);
        return value.includes("/api/places") && !/\/api\/places\/[^?]+/.test(value);
      }).length;
    const initialPlacesCalls = placesCalls();
    const regionsCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("/api/regions")
    ).length;
    expect(regionsCalls).toBe(1);
    expect(initialPlacesCalls).toBe(1);

    await act(async () => {
      callbacks?.onViewChange?.({ west: 108, south: 30, east: 110, north: 35 }, "program");
    });
    expect(screen.queryByRole("button", { name: "搜索此区域" })).not.toBeInTheDocument();

    await act(async () => {
      callbacks?.onViewChange?.({ west: 108, south: 30, east: 110, north: 35 }, "user");
      callbacks?.onViewChange?.({ west: 108, south: 30, east: 110, north: 35 }, "user");
      callbacks?.onViewChange?.({ west: 108, south: 30, east: 110, north: 35 }, "user");
    });
    expect(placesCalls()).toBe(initialPlacesCalls);
    expect(screen.getByRole("button", { name: "搜索此区域" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "搜索此区域" }));
    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("bounds")).toBe("108,30,110,35");
      expect(placesCalls()).toBe(initialPlacesCalls + 1);
    });
    expect(screen.queryByRole("button", { name: "搜索此区域" })).not.toBeInTheDocument();
    expect(screen.getByText("当前显示区域搜索结果")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("west=108"))).toBe(true);

    const fitsBeforeClear = adapter.fit.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "退出区域搜索" }));
    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("bounds")).toBeNull();
      expect(placesCalls()).toBe(initialPlacesCalls + 2);
      expect(screen.queryByText("当前显示区域搜索结果")).not.toBeInTheDocument();
    });
    const clearCall = fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("/api/places") && !url.includes("/api/places/"))
      .at(-1);
    expect(clearCall).not.toContain("west=");
    expect(factory).toHaveBeenCalledTimes(1);
    expect(adapter.fit).toHaveBeenCalledTimes(fitsBeforeClear + 1); // 清除后恢复 fit
  });

  it("waits for restored markers before fitting after a bounds deep-link clear", async () => {
    let resolveUnfiltered: ((value: Response) => void) | undefined;
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/api/regions")) return Promise.resolve(jsonResponse(regions));
      if (/\/api\/places\/[^?]+/.test(url)) return Promise.resolve(jsonResponse(detail));
      if (url.includes("/api/places")) {
        if (url.includes("west=")) return Promise.resolve(jsonResponse(places));
        return new Promise<Response>((resolve) => {
          resolveUnfiltered = resolve;
        });
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    let callbacks: MapCallbacks | null = null;
    const adapter: MapAdapter = {
      mount: vi.fn((_container, nextCallbacks: MapCallbacks) => {
        callbacks = nextCallbacks;
        return Promise.resolve();
      }),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);
    renderPage(["/?bounds=108,30,110,35"], {
      mapConfigured: true,
      mapAdapterFactory: factory,
    });

    await waitFor(() => expect(adapter.fitBounds).toHaveBeenCalled());
    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalled());
    const fitsBeforeClear = adapter.fit.mock.calls.length;

    await userEvent.click(screen.getByRole("button", { name: "退出区域搜索" }));
    await waitFor(() => expect(resolveUnfiltered).toBeDefined());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(adapter.fit).toHaveBeenCalledTimes(fitsBeforeClear);

    resolveUnfiltered?.(
      new Response(JSON.stringify(places), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    await waitFor(() => expect(adapter.fit).toHaveBeenCalledTimes(fitsBeforeClear + 1));
    expect(callbacks).not.toBeNull();
  });

  it("restores an area-search URL on refresh and applies the saved bounds", async () => {
    const adapter: MapAdapter = {
      mount: vi.fn().mockResolvedValue(undefined),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);
    const fetchMock = mockMapApi();
    vi.stubGlobal("fetch", fetchMock);
    renderPage(["/?bounds=108,30,110,35"], {
      mapConfigured: true,
      mapAdapterFactory: factory,
    });

    await screen.findByText("西安碑林博物馆");
    expect(screen.getByText("当前显示区域搜索结果")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("west=108"))).toBe(true);
    await waitFor(() =>
      expect(adapter.fitBounds).toHaveBeenCalledWith({
        west: 108,
        south: 30,
        east: 110,
        north: 35,
      })
    );
  });
});
