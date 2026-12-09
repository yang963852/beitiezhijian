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

class FakeMarker {
  handlers: (() => void)[] = [];
  addEventListener = vi.fn((type: string, handler: () => void) => {
    if (type === "click") this.handlers.push(handler);
  });
}

class FakeMap {
  centerAndZoom = vi.fn();
  addOverLay = vi.fn();
  clearOverLays = vi.fn();
  panTo = vi.fn();
  checkResize = vi.fn();
  destroy = vi.fn();
}

function fakeSdk() {
  const map = new FakeMap();
  const markers: FakeMarker[] = [];
  // 使用真正的构造函数（返回对象），适配器内部会 `new sdk.Map(...)`。
  function MapConstructor() {
    return map;
  }
  function MarkerConstructor() {
    const created = new FakeMarker();
    markers.push(created);
    return created;
  }
  const sdk = {
    Map: MapConstructor,
    LngLat: FakeLngLat,
    Marker: MarkerConstructor,
  } as unknown as TiandituNamespace;
  return { sdk, map, markers };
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

    await adapter.mount(container, [marker], { onMarkerClick });

    expect(loadSdk).toHaveBeenCalledTimes(1);
    expect(map.addOverLay).toHaveBeenCalledTimes(1);
    expect(markers).toHaveLength(1);
    markers[0]?.handlers[0]?.();
    expect(onMarkerClick).toHaveBeenCalledWith("p1");

    adapter.focus("p1", 10);
    expect(map.centerAndZoom).toHaveBeenCalled();
    adapter.fit();
    adapter.destroy();
    expect(map.clearOverLays).toHaveBeenCalled();
    expect(map.destroy).toHaveBeenCalled();
  });

  it("propagates a typed load failure", async () => {
    const adapter = createTiandituAdapter(() =>
      Promise.reject(new MapLoadError("timeout", "timed out"))
    );
    await expect(
      adapter.mount(document.createElement("div"), [marker], { onMarkerClick: () => {} })
    ).rejects.toMatchObject({ code: "timeout" });
    expect(() => adapter.destroy()).not.toThrow();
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
