/** T38：连续筛选只更新标记层，不重建地图实例。 */

import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { AtlasMap } from "../src/features/map/AtlasMap";
import type { MapAdapter, MapCallbacks } from "../src/features/map/types";
import type { PlaceSummary } from "../src/api/client";

const place = (id: string): PlaceSummary => ({
  id,
  name_zh: `地点${id}`,
  name_en: null,
  kind: "institution",
  province: "陕西",
  city: null,
  longitude: 108.9,
  latitude: 34.3,
  object_count: 0,
  coords_state: "secondary",
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AtlasMap view requests", () => {
  it("moves the view for a location result without touching markers", async () => {
    const adapter: MapAdapter = {
      mount: vi.fn().mockResolvedValue(undefined),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);

    render(
      <LocaleProvider>
        <AtlasMap
          places={[place("p1")]}
          selectedPlaceId={null}
          onSelectPlace={() => {}}
          loading={false}
          configured
          adapterFactory={factory}
          viewRequest={{ longitude: 108.9, latitude: 34.3, zoom: 9, nonce: 1 }}
        />
      </LocaleProvider>
    );

    await waitFor(() => expect(adapter.setView).toHaveBeenCalledWith(108.9, 34.3, 9));
    expect(adapter.setMarkers).toHaveBeenCalledTimes(1);
  });
});

describe("AtlasMap instance lifecycle", () => {
  it("keeps one adapter instance across five marker updates and destroys on unmount", async () => {
    let mountedCallbacks: MapCallbacks | null = null;
    const adapter: MapAdapter = {
      mount: vi.fn((_container, callbacks: MapCallbacks) => {
        mountedCallbacks = callbacks;
        return Promise.resolve();
      }),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => adapter);
    const onSelectPlace = vi.fn();

    const view = render(
      <LocaleProvider>
        <AtlasMap
          places={[place("p1")]}
          selectedPlaceId={null}
          onSelectPlace={onSelectPlace}
          loading={false}
          configured
          adapterFactory={factory}
        />
      </LocaleProvider>
    );

    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalledTimes(1));
    mountedCallbacks?.onMarkerClick("p1");
    expect(onSelectPlace).toHaveBeenCalledWith("p1");
    expect(adapter.focus).not.toHaveBeenCalled();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("atlas-map")).toBeInTheDocument();

    for (let index = 2; index <= 6; index += 1) {
      view.rerender(
        <LocaleProvider>
          <AtlasMap
            places={[place(`p${index}`)]}
            selectedPlaceId={null}
            onSelectPlace={() => {}}
            loading={false}
            configured
            adapterFactory={factory}
          />
        </LocaleProvider>
      );
    }

    await waitFor(() => expect(adapter.setMarkers).toHaveBeenCalledTimes(6));
    expect(factory).toHaveBeenCalledTimes(1);
    expect(adapter.setMarkers).toHaveBeenLastCalledWith([
      expect.objectContaining({ placeId: "p6" }),
    ]);

    view.unmount();
    expect(adapter.destroy).toHaveBeenCalledTimes(1);
  });
});
