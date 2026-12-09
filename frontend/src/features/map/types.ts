/**
 * 地图模块类型定义：应用层与地图提供者之间的边界。
 * 应用层只与 MapMarker、MapFailure、MapAdapter 交互，
 * 具体地图 SDK（天地图等）隐藏在适配器后面。
 * 标记位置使用存储的 WGS84 值原样传给提供者，不做 datum 变换。
 */

/** 地图标记：一个有坐标的收藏地点 */
export interface MapMarker {
  placeId: string;
  /** WGS84 longitude, decimal degrees. */
  longitude: number;
  /** WGS84 latitude, decimal degrees. */
  latitude: number;
  label: string;
  /** True when the source is secondary and not institution-verified. */
  provisional?: boolean;
}

export type MapFailureCode =
  "missing-key" | "missing-coordinates" | "script-error" | "timeout" | "sdk-error";

export interface MapFailure {
  code: MapFailureCode;
  message: string;
}

export interface MapCallbacks {
  onMarkerClick: (placeId: string) => void;
}

export interface MapAdapter {
  mount(container: HTMLElement, markers: MapMarker[], callbacks: MapCallbacks): Promise<void>;
  focus: (placeId: string, zoom?: number) => void;
  fit: () => void;
  destroy: () => void;
}
