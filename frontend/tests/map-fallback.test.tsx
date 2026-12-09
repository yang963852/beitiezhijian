/** 地图降级文案随界面语言切换，且不再用显示字符串判断状态。 */

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider } from "../src/i18n";
import { AtlasMap } from "../src/features/map/AtlasMap";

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

    expect(screen.getByText("未配置地图密钥，地点列表仍可浏览。")).toBeInTheDocument();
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
      screen.getByText("No map key is configured; the place list remains available.")
    ).toBeInTheDocument();
    expect(screen.getByText("Tianditu")).toBeInTheDocument();
  });
});
