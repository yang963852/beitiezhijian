/**
 * 定位与上次省市偏好（T41）。
 *
 * 隐私边界：
 * - 只把上次选择的省/市名称写入 localStorage；绝不存经纬度。
 * - 定位结果只用于地图视野，不写 URL、不入日志、不持久化坐标。
 * - 拒绝/失败后记录“不再自动请求”标记；手动按钮仍可再次请求。
 */

export interface StoredRegion {
  province: string;
  city?: string;
}

export interface LocatedPoint {
  longitude: number;
  latitude: number;
}

const REGION_KEY = "beitie.map.region";
const GEOLOCATION_KEY = "beitie.map.geolocation";
const DENIED_VALUE = "denied";

/** 读取上次省市；缺失、非法或存储受限时返回 null。 */
export function readStoredRegion(): StoredRegion | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(REGION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const value = parsed as { province?: unknown; city?: unknown };
    if (typeof value.province !== "string" || !value.province.trim()) return null;
    return {
      province: value.province,
      ...(typeof value.city === "string" && value.city.trim() ? { city: value.city } : {}),
    };
  } catch {
    return null;
  }
}

/** 保存上次省市；region 为 null 时清除。只写名称，不写坐标。 */
export function writeStoredRegion(region: StoredRegion | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (!region) {
      localStorage.removeItem(REGION_KEY);
      return;
    }
    localStorage.setItem(
      REGION_KEY,
      JSON.stringify({ province: region.province, ...(region.city ? { city: region.city } : {}) })
    );
  } catch {
    // 存储受限只影响下次恢复。
  }
}

/** 是否已记录拒绝/不再自动定位。 */
export function geolocationDenied(): boolean {
  try {
    return (
      typeof localStorage !== "undefined" && localStorage.getItem(GEOLOCATION_KEY) === DENIED_VALUE
    );
  } catch {
    return false;
  }
}

/** 记录不再自动请求定位；手动按钮不受影响。 */
export function markGeolocationDenied(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(GEOLOCATION_KEY, DENIED_VALUE);
    }
  } catch {
    // 存储受限时仅本次会话不再自动请求。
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
