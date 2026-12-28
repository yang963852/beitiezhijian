/** T35：双栏地图页、地图容器非零结构、窄屏列表折叠。 */

import { act, render, screen, waitFor, within } from "@testing-library/react";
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
  provinces: ["陕西", "overseas"],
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
  {
    ...detailNoCoords,
    id: "place-kyoto-national-museum",
    name_zh: "京都国立博物馆",
    province: "overseas",
    object_count: 1,
  },
  {
    ...detail,
    id: "place-met-museum",
    name_zh: "大都会艺术博物馆",
    province: "overseas",
    object_count: 1,
  },
  {
    ...detailNoCoords,
    id: "place-sannomaru-shozokan",
    name_zh: "日本测试馆",
    province: "overseas",
    object_count: 1,
  },
];

const objects = [
  ...detail.objects.map((object) => ({ ...object, collection_place: places[0] })),
  { ...detailNoCoords.objects[0], collection_place: places[1] },
  { ...detail.objects[0], id: "o4", title_zh: "日本所藏拓本", collection_place: places[2] },
  {
    ...detail.objects[0],
    id: "o5",
    title_zh: "美国所藏摹本",
    object_type: "manuscript-copy",
    collection_place: places[3],
  },
  {
    ...detailNoCoords.objects[0],
    id: "o6",
    title_zh: "日本所藏摹本",
    object_type: "manuscript-copy",
    collection_place: places[4],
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
    const params = new URL(url, "http://test").searchParams;
    if (url.startsWith("/api/objects")) {
      const type = params.get("object_type");
      return Promise.resolve(
        jsonResponse(type ? objects.filter((object) => object.object_type === type) : objects)
      );
    }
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
    if (url.includes("/api/places")) {
      const province = params.get("province");
      return Promise.resolve(
        jsonResponse(province ? places.filter((place) => place.province === province) : places)
      );
    }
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

    expect(await screen.findByRole("link", { name: /曹全碑拓本/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "天地图" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "访碑" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "碑帖实物" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /找作品/ })).toHaveAttribute("href", "/works");
    expect(screen.queryByRole("button", { name: "搜地点" })).not.toBeInTheDocument();
    expect(screen.getByTestId("atlas-map")).toBeInTheDocument();
  });

  it("keeps area controls clear of the offline map and usable with the list collapsed", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?bounds=100,30,110,40"], { mapConfigured: false });
    const map = within(screen.getByRole("region", { name: "天地图" }));
    const panel = within(screen.getByRole("region", { name: "碑帖实物" }));
    await userEvent.click(panel.getByRole("button", { name: "收起碑帖列表" }));
    expect(map.getByRole("status")).toHaveTextContent("未配置地图密钥");
    expect(panel.getByText("当前显示区域搜索结果")).toBeInTheDocument();
    await userEvent.click(panel.getByRole("button", { name: "退出区域搜索" }));
    expect(locationSearch()).not.toContain("bounds");
  });

  it("reframes on province, country and history changes, discarding old area bounds", async () => {
    const adapter = {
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
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?bounds=100,30,110,40"], {
      mapConfigured: true,
      mapAdapterFactory: () => adapter,
    });
    await waitFor(() => expect(adapter.fitBounds).toHaveBeenCalled());
    const region = screen.getByLabelText("省份或国家");
    const before = adapter.fit.mock.calls.length;
    await userEvent.selectOptions(region, "陕西");
    await waitFor(() => expect(adapter.fit).toHaveBeenCalledTimes(before + 1));
    expect(locationSearch()).not.toContain("bounds");
    expect(adapter.setMarkers).toHaveBeenLastCalledWith([
      expect.objectContaining({ placeId: "p1" }),
    ]);
    expect(adapter.setMarkers.mock.invocationCallOrder.at(-1)).toBeLessThan(
      adapter.fit.mock.invocationCallOrder.at(-1)!
    );
    await userEvent.selectOptions(region, "country:US");
    await waitFor(() => expect(adapter.fit).toHaveBeenCalledTimes(before + 2));
    expect(adapter.setMarkers).toHaveBeenLastCalledWith([
      expect.objectContaining({ placeId: "place-met-museum" }),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "back" }));
    await waitFor(() => expect(adapter.fit).toHaveBeenCalledTimes(before + 3));
    await userEvent.selectOptions(region, "");
    await waitFor(() => expect(adapter.setView).toHaveBeenCalledWith(104.2, 35.9, 4));
    expect(adapter.mount).toHaveBeenCalledTimes(1);
  });

  it("collapses and expands the list on narrow screens without losing the toggle", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage();
    await screen.findByRole("link", { name: /曹全碑拓本/ });

    const toggle = screen.getByRole("button", { name: "收起碑帖列表" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(toggle);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "展开碑帖列表" })).toHaveAttribute(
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
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
    expect(screen.queryByLabelText("城市")).not.toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("province=shaanxi");
  });

  it("ignores old city, place-kind and search filters but still applies the province", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?province=陕西&city=西安&kind=institution&q=旧筛选"]);
    expect(await screen.findByRole("link", { name: /曹全碑拓本/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /日本所藏拓本/ })).not.toBeInTheDocument();
    expect(Object.fromEntries(new URLSearchParams(locationSearch()))).toEqual({ province: "陕西" });
  });

  it("filters the same object list by country and type even if a place has no coordinates", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage();
    await screen.findByRole("option", { name: "日本" });
    await userEvent.selectOptions(screen.getByLabelText("省份或国家"), "country:JP");
    expect(await screen.findByRole("link", { name: /日本所藏摹本/ })).toHaveAttribute(
      "href",
      "/objects/o6"
    );
    await userEvent.selectOptions(screen.getByLabelText("碑帖类型"), "rubbing");
    expect(screen.queryByRole("link", { name: /日本所藏摹本/ })).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /日本所藏拓本/ })).toHaveAttribute(
      "href",
      "/objects/o4"
    );
    expect(screen.queryByRole("link", { name: /曹全碑拓本|美国所藏摹本/ })).not.toBeInTheDocument();
    expect(screen.queryByText("京都国立博物馆")).not.toBeInTheDocument();
    expect(Object.fromEntries(new URLSearchParams(locationSearch()))).toEqual({
      country: "JP",
      object_type: "rubbing",
    });
  });

  it("restores a country and object type from the URL, then switches to a province", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?country=US&object_type=manuscript-copy"]);
    expect(await screen.findByRole("link", { name: /美国所藏摹本/ })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("省份或国家"), "陕西");
    expect(await screen.findByText("当前筛选下暂无收录的碑帖。")).toBeInTheDocument();
    expect(Object.fromEntries(new URLSearchParams(locationSearch()))).toEqual({
      province: "陕西",
      object_type: "manuscript-copy",
    });
    await userEvent.selectOptions(screen.getByLabelText("碑帖类型"), "");
    expect(await screen.findByRole("link", { name: /曹全碑拓本/ })).toBeInTheDocument();
  });
  it("restores a selected place from a deep link and shows its holdings", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?place=p1"]);

    expect(await screen.findByRole("heading", { name: "西安碑林博物馆" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "已选地点" })).getByText("曹全碑拓本")
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "已选地点" })).getByText("2 件实物")
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "已选地点" })).toBeInTheDocument();
  });

  it("selects a place from the list, writes place to the URL and previews holdings", async () => {
    vi.stubGlobal("fetch", mockMapApi());
    renderPage();

    await screen.findByRole("link", { name: /曹全碑拓本/ });
    await userEvent.click(screen.getByRole("button", { name: "查看曹全碑拓本的藏地" }));

    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("place")).toBe("p1");
      expect(screen.getByRole("region", { name: "已选地点" })).toBeInTheDocument();
      expect(
        within(screen.getByRole("region", { name: "已选地点" })).getByText("曹全碑拓本")
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole("region", { name: "已选地点" })).getByText("2 件实物")
      ).toBeInTheDocument();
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

    await screen.findByRole("link", { name: /曹全碑拓本/ });
    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "查看曹全碑拓本的藏地" }));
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

    await screen.findByRole("link", { name: /曹全碑拓本/ });
    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "查看曹全碑拓本的藏地" }));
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

    await screen.findByRole("link", { name: /曹全碑拓本/ });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "看我附近" }));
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
    await userEvent.click(screen.getByRole("button", { name: "看我附近" }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(2));
    await screen.findByRole("option", { name: "陕西" });
    await userEvent.selectOptions(screen.getByLabelText("省份或国家"), "陕西");
    const setViewCalls = adapter.setView.mock.calls.length;
    await act(async () => {
      resolvePosition?.(successPosition(121.5, 31.2));
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "看我附近" })).toBeEnabled();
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
      if (url.includes("/api/objects")) return Promise.resolve(jsonResponse(objects));
      if (url.includes("/api/places/p1")) return delayedP1;
      if (url.includes("/api/places/p2")) return Promise.resolve(jsonResponse(detailNoCoords));
      if (url.includes("/api/places")) return Promise.resolve(jsonResponse(places));
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    await screen.findByRole("link", { name: /曹全碑拓本/ });
    await userEvent.click(screen.getByRole("button", { name: "查看曹全碑拓本的藏地" }));
    await userEvent.click(screen.getByRole("button", { name: "查看残石拓片的藏地" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "无坐标遗址" })).toBeInTheDocument();
      expect(
        within(screen.getByRole("region", { name: "已选地点" })).getByText("残石拓片")
      ).toBeInTheDocument();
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
    expect(screen.getByRole("link", { name: /曹全碑拓本/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "关闭预览" }));

    await waitFor(() => {
      expect(new URLSearchParams(locationSearch()).get("place")).toBeNull();
    });
  });

  it("restores the province from old preferences with replace when the URL has no map intent", async () => {
    localStorage.setItem("beitie.map.region", JSON.stringify({ province: "陕西", city: "西安" }));
    const getCurrentPosition = vi.fn();
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/"]);

    await waitFor(() => {
      const params = new URLSearchParams(locationSearch());
      expect(params.get("province")).toBe("陕西");
      expect(params.get("city")).toBeNull();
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

    await screen.findByRole("link", { name: /曹全碑拓本/ });
    await userEvent.click(screen.getByRole("button", { name: "看我附近" }));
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

  it("keeps the national list and hands focus to the region select when location is refused", async () => {
    const getCurrentPosition = vi.fn((_success, error: (value: unknown) => void) => {
      error({ code: 1 });
    });
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/"]);

    await screen.findByRole("link", { name: /曹全碑拓本/ });
    expect(getCurrentPosition).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "看我附近" }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText("省份或国家")).toHaveFocus());
    expect(screen.getByRole("link", { name: /日本所藏拓本/ })).toBeInTheDocument();
    expect(new URLSearchParams(locationSearch()).get("province")).toBeNull();

    // 拒绝后仍可再次点击申请。
    await userEvent.click(screen.getByRole("button", { name: "看我附近" }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(2));
  });

  it("does not request location when the URL already has map intent", async () => {
    const getCurrentPosition = vi.fn();
    stubGeolocation(getCurrentPosition);
    vi.stubGlobal("fetch", mockMapApi());
    renderPage(["/?province=%E9%99%95%E8%A5%BF"]);

    await screen.findByRole("link", { name: /曹全碑拓本/ });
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
      if (url.includes("/api/objects")) return Promise.resolve(jsonResponse(objects));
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

    await screen.findByRole("link", { name: /曹全碑拓本/ });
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
