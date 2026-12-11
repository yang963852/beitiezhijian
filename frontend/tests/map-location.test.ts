/** T41：省市偏好只存名称，定位只返回坐标，不持久化坐标。 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  geolocationDenied,
  markGeolocationDenied,
  readStoredRegion,
  requestCityLocation,
  writeStoredRegion,
} from "../src/features/map/location";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete (navigator as { geolocation?: unknown }).geolocation;
});

describe("stored region", () => {
  it("restores old province preferences and round-trips a country", () => {
    localStorage.setItem("beitie.map.region", JSON.stringify({ province: "陕西", city: "西安" }));
    expect(readStoredRegion()).toEqual({ province: "陕西" });
    writeStoredRegion({ country: "JP" });
    expect(readStoredRegion()).toEqual({ country: "JP" });
    expect(JSON.stringify(localStorage)).not.toContain("108.");
  });

  it("ignores malformed or empty values", () => {
    localStorage.setItem("beitie.map.region", "{bad json");
    expect(readStoredRegion()).toBeNull();
    localStorage.setItem("beitie.map.region", JSON.stringify({ province: "" }));
    expect(readStoredRegion()).toBeNull();
  });

  it("clears the stored region", () => {
    writeStoredRegion({ province: "陕西" });
    writeStoredRegion(null);
    expect(readStoredRegion()).toBeNull();
  });
});

describe("geolocation preference", () => {
  it("records and reads the denied marker", () => {
    expect(geolocationDenied()).toBe(false);
    markGeolocationDenied();
    expect(geolocationDenied()).toBe(true);
    expect(localStorage.getItem("beitie.map.geolocation")).toBe("denied");
  });
});

describe("requestCityLocation", () => {
  it("rejects when geolocation is unsupported", async () => {
    await expect(requestCityLocation()).rejects.toThrow("geolocation-unsupported");
  });

  it("requests a coarse, time-limited position and returns only coordinates", async () => {
    const getCurrentPosition = vi.fn((success: (position: unknown) => void) => {
      success({ coords: { longitude: 108.9, latitude: 34.3 } });
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    await expect(requestCityLocation()).resolves.toEqual({
      longitude: 108.9,
      latitude: 34.3,
    });
    expect(getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: false, timeout: 8_000 })
    );
  });
});
