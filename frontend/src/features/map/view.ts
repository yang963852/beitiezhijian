import { DEFAULT_VIEW } from "./config";
import type { MapBounds, MapMarker } from "./types";

/** 地图视野：中心点经纬度 + 缩放级别 */
export interface MapView {
  longitude: number;
  latitude: number;
  zoom: number;
}

/** 单个标记时的缩放级别：能看清建筑而非国家 */
const SINGLE_MARKER_ZOOM = 12;
const MIN_ZOOM = 4; // 最远视野（中国全国）
const MAX_ZOOM = 12; // 最近视野（建筑级）

/**
 * 根据标记集合计算初始和"显示全部"的视野。
 *
 * 旧版以第一个标记为中心、固定缩放，导致两城市语料可能打开时只看到一个点。
 * 此函数根据所有标记的经纬度范围计算合适的中心点和缩放级别。
 * 不特定于任何地图 SDK：适配器将数值传给所封装的 SDK。
 *
 * 经度度数随纬度缩小，所以两个跨度需在同一单位下比较后再选缩放。
 * 缩放是世界宽度的 2 的幂次，故使用对数；常数裁剪视口边缘的留白。
 */
export function computeView<T extends Pick<MapMarker, "longitude" | "latitude">>(
  markers: T[]
): MapView {
  if (markers.length === 0) return { ...DEFAULT_VIEW };

  const first = markers[0];
  if (markers.length === 1 && first) {
    return { longitude: first.longitude, latitude: first.latitude, zoom: SINGLE_MARKER_ZOOM };
  }

  const longitudes = markers.map((marker) => marker.longitude);
  const latitudes = markers.map((marker) => marker.latitude);
  const minLongitude = Math.min(...longitudes);
  const maxLongitude = Math.max(...longitudes);
  const minLatitude = Math.min(...latitudes);
  const maxLatitude = Math.max(...latitudes);

  const centerLongitude = (minLongitude + maxLongitude) / 2;
  const centerLatitude = (minLatitude + maxLatitude) / 2;

  const latitudeScale = Math.max(0.2, Math.cos((centerLatitude * Math.PI) / 180));
  const longitudeSpan = (maxLongitude - minLongitude) * latitudeScale;
  const latitudeSpan = maxLatitude - minLatitude;
  // Two markers at the same point still need a finite, readable zoom.
  const span = Math.max(longitudeSpan, latitudeSpan, 0.01);

  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(Math.log2(360 / span) - 0.7)));

  return { longitude: centerLongitude, latitude: centerLatitude, zoom };
}

/** 由矩形计算中心与缩放（T18 §2.1 bounds 优先级 / T42）。 */
export function viewForBounds(bounds: MapBounds): MapView {
  const centerLongitude = (bounds.west + bounds.east) / 2;
  const centerLatitude = (bounds.south + bounds.north) / 2;
  const latitudeScale = Math.max(0.2, Math.cos((centerLatitude * Math.PI) / 180));
  const longitudeSpan = (bounds.east - bounds.west) * latitudeScale;
  const latitudeSpan = bounds.north - bounds.south;
  const span = Math.max(longitudeSpan, latitudeSpan, 0.01);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(Math.log2(360 / span) - 0.7)));
  return { longitude: centerLongitude, latitude: centerLatitude, zoom };
}
