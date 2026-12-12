/**
 * 定位与上次省份或国家偏好（T41）。
 *
 * 隐私边界：
 * - 只把上次选择的区域写入 localStorage；绝不存经纬度。
 * - 定位结果只用于地图视野，不写 URL、不入日志、不持久化坐标。
 * - 只有读者点击「看我附近」才会申请定位（§02 初到访碑）。
 */

import { overseasCountries, type OverseasCountry } from "../../config/overseas-places";

type StoredRegion =
  { province: string; country?: never } | { country: OverseasCountry; province?: never };

export interface LocatedPoint {
  longitude: number;
  latitude: number;
}

const REGION_KEY = "beitie.map.region";

/** 旧的省市偏好只恢复省份。 */
export function readStoredRegion(): StoredRegion | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(REGION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const value = parsed as { province?: unknown; country?: unknown };
    const country = overseasCountries.find((code) => code === value.country);
    if (country) return { country };
    return typeof value.province === "string" && value.province.trim()
      ? { province: value.province }
      : null;
  } catch {
    return null;
  }
}

/** 保存上次区域；region 为 null 时清除。 */
export function writeStoredRegion(region: StoredRegion | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (!region) {
      localStorage.removeItem(REGION_KEY);
      return;
    }
    localStorage.setItem(REGION_KEY, JSON.stringify(region));
  } catch {
    // 存储受限只影响下次恢复。
  }
}

/**
 * 城市级粗定位：低精度、8 秒超时、不持续追踪。
 * 结果只含经纬度，调用方不得写入 URL/存储/日志。
 */
export function requestCityLocation(): Promise<LocatedPoint> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("geolocation-unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          longitude: position.coords.longitude,
          latitude: position.coords.latitude,
        }),
      (error) => reject(error),
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 600_000 }
    );
  });
}
