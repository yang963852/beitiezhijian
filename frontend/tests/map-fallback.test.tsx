/** 地图降级文案随界面语言切换，且不再用显示字符串判断状态。 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { AtlasMap } from "../src/features/map/AtlasMap";
import { MapLoadError } from "../src/features/map/tianditu";
import type { MapAdapter } from "../src/features/map/types";

const place = {
  id: "p1",
  name_zh: "西安碑林",
  name_en: "Xi'an Beilin Museum",
  kind: "institution",
  province: "陕西",
  longitude: 108.95,
  latitude: 34.23,
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.lang = "zh-Hans";
});

describe("AtlasMap fallback", () => {
  it("shows the localized missing-key hint in Chinese", () => {
    render(
      <LocaleProvider>
        <AtlasMap
          places={[place]}
          selectedPlaceId={null}
          onSelectPlace={() => {}}
          loading={false}
        />
      </LocaleProvider>
    );

    expect(screen.getByText("未配置地图密钥，碑帖列表仍可浏览。")).toBeInTheDocument();
    expect(screen.getByText("天地图")).toBeInTheDocument();
  });

  it("shows the localized missing-key hint in English", () => {
    localStorage.setItem("beitie.locale", "en");
    render(
      <LocaleProvider>
        <AtlasMap
          places={[place]}
          selectedPlaceId={null}
          onSelectPlace={() => {}}
          loading={false}
        />
      </LocaleProvider>
    );

    expect(
      screen.getByText("No map key is configured; the object list remains available.")
    ).toBeInTheDocument();
    expect(screen.getByText("Tianditu")).toBeInTheDocument();
  });

  it("shows a no-coordinate hint when the adapter mounts with no drawable places", async () => {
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
    render(
      <LocaleProvider>
        <AtlasMap
          places={[]}
          selectedPlaceId={null}
          onSelectPlace={() => {}}
          loading={false}
          configured
          adapterFactory={() => adapter}
        />
      </LocaleProvider>
    );

    expect(await screen.findByText("当前结果暂无可在地图上显示的收藏地点。")).toBeInTheDocument();
  });

  it("keeps the SDK failure and retry visible when there are no drawable places", async () => {
    const adapter: MapAdapter = {
      mount: vi.fn().mockRejectedValue(new MapLoadError("script-error", "offline")),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    render(
      <LocaleProvider>
        <AtlasMap
          places={[]}
          selectedPlaceId={null}
          onSelectPlace={() => {}}
          loading={false}
          configured
          adapterFactory={() => adapter}
        />
      </LocaleProvider>
    );

    expect(await screen.findByText("地图脚本加载失败。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新加载" })).toBeInTheDocument();
    expect(screen.queryByText("当前结果暂无可在地图上显示的收藏地点。")).not.toBeInTheDocument();
  });

  it("offers a user-triggered retry after a script failure, once per click", async () => {
    const failingAdapter: MapAdapter = {
      mount: vi.fn().mockRejectedValue(new MapLoadError("script-error", "offline")),
      setMarkers: vi.fn(),
      setSelected: vi.fn(),
      focus: vi.fn(),
      setView: vi.fn(),
      fitBounds: vi.fn(),
      fit: vi.fn(),
      getBounds: vi.fn(() => null),
      destroy: vi.fn(),
    };
    const factory = vi.fn(() => failingAdapter);

    render(
      <LocaleProvider>
        <AtlasMap
          places={[place]}
          selectedPlaceId={null}
          onSelectPlace={() => {}}
          loading={false}
          configured
          adapterFactory={factory}
        />
      </LocaleProvider>
    );

    expect(await screen.findByText("地图脚本加载失败。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));
    await waitFor(() => expect(factory).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("地图脚本加载失败。")).toBeInTheDocument();
  });
});
