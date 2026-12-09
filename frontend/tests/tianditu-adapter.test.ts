/** T37/T38 适配器：加载、标记点击、聚焦、销毁与失败映射（假 SDK）。 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTiandituAdapter,
  MapLoadError,
  toMapFailure,
  type TiandituNamespace,
} from "../src/features/map/tianditu";
import type { MapMarker } from "../src/features/map/types";

class FakeLngLat {
  constructor(
    public longitude: number,
    public latitude: number
  ) {}
}

class FakeLabel {
  constructor(public options: { text: string; position: unknown }) {}
}

class FakeMarker {
  handlers: (() => void)[] = [];
  addEventListener = vi.fn((type: string, handler: () => void) => {
    if (type === "click") this.handlers.push(handler);
  });
}

class FakeMap {
  zoom = 4;
  getZoom = vi.fn(() => this.zoom);
  centerAndZoom = vi.fn();
  addOverLay = vi.fn();
  clearOverLays = vi.fn();
  panTo = vi.fn();
  checkResize = vi.fn();
  destroy = vi.fn();
  listeners = new Map<string, (() => void)[]>();
  addEventListener = vi.fn((type: string, handler: () => void) => {
    const list = this.listeners.get(type) ?? [];
    list.push(handler);
    this.listeners.set(type, list);
  });
  removeEventListener = vi.fn((type: string, handler: () => void) => {
    const list = (this.listeners.get(type) ?? []).filter((item) => item !== handler);
    if (list.length) this.listeners.set(type, list);
    else this.listeners.delete(type);
  });
  trigger = (type: string) => {
    for (const handler of this.listeners.get(type) ?? []) handler();
  };
  getBounds = vi.fn(() => ({
    getWest: () => 108,
    getSouth: () => 30,
    getEast: () => 110,
    getNorth: () => 35,
  }));
}

function fakeSdk() {
  const map = new FakeMap();
  const markers: FakeMarker[] = [];
  // 使用真正的构造函数（返回对象），适配器内部会 `new sdk.Map(...)`。
  function MarkerConstructor() {
    const created = new FakeMarker();
    markers.push(created);
    return created;
  }
  let mapCalls = 0;
  function CountingMapConstructor() {
    mapCalls += 1;
    return map;
  }
  const sdk = {
    Map: CountingMapConstructor,
    LngLat: FakeLngLat,
    Marker: MarkerConstructor,
    Label: FakeLabel,
  } as unknown as TiandituNamespace;
  return { sdk, map, markers, mapCalls: () => mapCalls };
}

const marker: MapMarker = {
  placeId: "p1",
  longitude: 108.9,
  latitude: 34.3,
  label: "西安碑林",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createTiandituAdapter", () => {
  it("mounts once, wires marker clicks and cleans up", async () => {
    const { sdk, map, markers } = fakeSdk();
    const loadSdk = vi.fn().mockResolvedValue(sdk);
    const onMarkerClick = vi.fn();
    const adapter = createTiandituAdapter(loadSdk);
    const container = document.createElement("div");

    await adapter.mount(container, { onMarkerClick });
    adapter.setMarkers([marker]);

    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(map.addOverLay).toHaveBeenCalledTimes(1);
    expect(markers).toHaveLength(1);
    markers[0]?.handlers[0]?.();
    expect(onMarkerClick).toHaveBeenCalledWith("p1");

    adapter.focus("p1", 10);
    expect(map.centerAndZoom).toHaveBeenCalled();
    expect(adapter.getBounds()).toEqual({ west: 108, south: 30, east: 110, north: 35 });
    adapter.fit();
    adapter.destroy();
    expect(map.clearOverLays).toHaveBeenCalled();
    expect(map.destroy).toHaveBeenCalled();
    expect(map.listeners.size).toBe(0);
  });

  it("propagates a typed load failure", async () => {
    const adapter = createTiandituAdapter(() =>
      Promise.reject(new MapLoadError("timeout", "timed out"))
    );
    await expect(
      adapter.mount(document.createElement("div"), { onMarkerClick: () => {} })
    ).rejects.toMatchObject({ code: "timeout" });
    expect(() => adapter.destroy()).not.toThrow();
  });
});

describe("setMarkers lifecycle", () => {
  it("replaces markers on one instance and filters invalid coordinates", async () => {
    const { sdk, map, markers, mapCalls } = fakeSdk();
    const adapter = createTiandituAdapter(vi.fn().mockResolvedValue(sdk));
    await adapter.mount(document.createElement("div"), { onMarkerClick: () => {} });

    adapter.setMarkers([
      marker,
      marker,
      { ...marker, placeId: "bad", longitude: Number.NaN },
      { ...marker, placeId: "out", longitude: 200 },
    ]);
    expect(markers).toHaveLength(1);
    expect(map.addOverLay).toHaveBeenCalledTimes(1);

    adapter.setMarkers([{ ...marker, placeId: "p2" }]);
    // 每次替换标记层前清理旧覆盖物；地图实例不重建。
    expect(map.clearOverLays).toHaveBeenCalledTimes(2);
    expect(map.addOverLay).toHaveBeenCalledTimes(2);
    expect(mapCalls()).toBe(1);
    adapter.destroy();
  });

  it("reports view changes with user/program reasons", async () => {
    vi.useFakeTimers();
    const { sdk, map } = fakeSdk();
    const onViewChange = vi.fn();
    const adapter = createTiandituAdapter(vi.fn().mockResolvedValue(sdk));
    await adapter.mount(document.createElement("div"), {
      onMarkerClick: () => {},
      onViewChange,
    });
    adapter.setMarkers([marker]);

    map.trigger("moveend");
    vi.advanceTimersByTime(300);
    expect(onViewChange).toHaveBeenLastCalledWith(
      { west: 108, south: 30, east: 110, north: 35 },
      "user"
    );

    adapter.focus("p1", 10);
    map.trigger("zoomend");
    vi.advanceTimersByTime(300);
    expect(onViewChange).toHaveBeenLastCalledWith(
      { west: 108, south: 30, east: 110, north: 35 },
      "program"
    );
    adapter.destroy();
    vi.useRealTimers();
  });
});

describe("clustering integration", () => {
  it("renders one cluster at low zoom and individual markers at max zoom", async () => {
    const { sdk, map, markers } = fakeSdk();
    const adapter = createTiandituAdapter(vi.fn().mockResolvedValue(sdk));
    await adapter.mount(document.createElement("div"), { onMarkerClick: () => {} });

    adapter.setMarkers([marker, { ...marker, placeId: "p2" }, { ...marker, placeId: "p3" }]);
    expect(markers).toHaveLength(1); // 一个簇标记
    expect(map.addOverLay).toHaveBeenCalledWith(
      expect.objectContaining({ options: expect.objectContaining({ text: "3" }) })
    );

    map.zoom = 12;
    map.trigger("zoomend");
    expect(markers).toHaveLength(4); // 簇 + 三个独立点
    adapter.destroy();
  });
});

describe("toMapFailure", () => {
  it("keeps typed codes and falls back to sdk-error", () => {
    expect(toMapFailure(new MapLoadError("script-error", "404"))).toEqual({
      code: "script-error",
      message: "404",
    });
    expect(toMapFailure(new Error("boom"))).toEqual({ code: "sdk-error", message: "boom" });
  });
});
