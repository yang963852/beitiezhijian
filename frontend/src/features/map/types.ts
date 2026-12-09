/**
 * 地图模块类型定义：应用层与地图提供者之间的边界。
 * 应用层只与 MapMarker、MapBounds、MapFailure、MapAdapter 交互，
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

/** 视野矩形：WGS84 十进制度，闭区间。 */
export interface MapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface MapCallbacks {
  onMarkerClick: (placeId: string) => void;
  /** 稳定视野变化；reason 区分用户手势与程序 focus/fit（T42）。 */
  onViewChange?: (bounds: MapBounds, reason: "user" | "program") => void;
}

export interface MapAdapter {
  /** 创建地图实例并绑定事件；只调用一次。 */
  mount(container: HTMLElement, callbacks: MapCallbacks): Promise<void>;
  /** 替换标记层；保留地图实例、中心与缩放。 */
  setMarkers(markers: MapMarker[]): void;
  /** 更新选中高亮；不移动视野。 */
  setSelected(placeId: string | null): void;
  focus(placeId: string, zoom?: number): void;
  /** 把视野移到指定点；用于城市级定位，不改变筛选或选中。 */
  setView(longitude: number, latitude: number, zoom: number): void;
  /** 把视野适配到矩形；用于 bounds 深链接与区域搜索。 */
  fitBounds(bounds: MapBounds): void;
  fit(): void;
  /** 当前稳定视野；SDK 不支持时返回 null。 */
  getBounds(): MapBounds | null;
  destroy(): void;
}
