import { LOAD_TIMEOUT_MS, TIANDITU_SCRIPT_URL } from "./config";
import { clusterMarkers, MAX_CLUSTER_ZOOM } from "./cluster";
import type {
  MapAdapter,
  MapBounds,
  MapCallbacks,
  MapFailure,
  MapFailureCode,
  MapMarker,
} from "./types";
import { computeView, viewForBounds } from "./view";

/**
 * 天地图适配器：将天地图 SDK 封装为统一的 MapAdapter 接口。
 * 仅使用官方文档化的 JavaScript API 4.0 调用，不涉及逆向工程。
 *
 * 生命周期（T18 §3 / T38）：mount 只创建一次地图实例；setMarkers 只替换
 * 标记层并保留视野；setSelected 只更新选中；destroy 清理监听器/观察者/标记。
 */
interface TiandituPointLike {
  getLng?: () => number;
  getLat?: () => number;
  lng?: number;
  lat?: number;
}

interface TiandituBoundsLike {
  getWest?: () => number;
  getSouth?: () => number;
  getEast?: () => number;
  getNorth?: () => number;
  getSouthWest?: () => TiandituPointLike;
  getNorthEast?: () => TiandituPointLike;
  west?: number;
  south?: number;
  east?: number;
  north?: number;
}

interface TiandituMap {
  centerAndZoom: (lnglat: unknown, zoom: number) => void;
  addOverLay: (overlay: unknown) => void;
  clearOverLays?: () => void;
  panTo?: (lnglat: unknown) => void;
  /** Recomputed when the container changes size; tiles are otherwise stale. */
  checkResize?: () => void;
  addEventListener?: (type: string, handler: () => void) => void;
  removeEventListener?: (type: string, handler: () => void) => void;
  getBounds?: () => TiandituBoundsLike | null;
  getLngLatBounds?: () => TiandituBoundsLike | null;
  getZoom?: () => number;
  destroy?: () => void;
}

interface TiandituMarker {
  addEventListener: (type: string, handler: () => void) => void;
}

interface TiandituLabel {
  addEventListener?: (type: string, handler: () => void) => void;
}

export interface TiandituNamespace {
  Map: new (container: HTMLElement | string) => TiandituMap;
  LngLat: new (longitude: number, latitude: number) => unknown;
  Marker: new (lnglat: unknown) => TiandituMarker;
  /** 官方 4.0 若提供文字注记，用于显示簇计数；不存在时回退无文字簇标记。 */
  Label?: new (options: { text: string; position: unknown }) => TiandituLabel;
}

export type TiandituSdkLoader = () => Promise<TiandituNamespace>;

declare global {
  interface Window {
    T?: TiandituNamespace;
  }
}

const SCRIPT_SELECTOR = 'script[data-map-provider="tianditu"]';

export class MapLoadError extends Error {
  readonly code: MapFailureCode;

  constructor(code: MapFailureCode, message: string) {
    super(message);
    this.name = "MapLoadError";
    this.code = code;
  }
}

export function toMapFailure(error: unknown): MapFailure {
  if (error instanceof MapLoadError) {
    return { code: error.code, message: error.message };
  }
  return {
    code: "sdk-error",
    message: error instanceof Error ? error.message : "The provider SDK failed to initialise.",
  };
}

/**
 * Provider view of a stored coordinate.
 *
 * No datum transformation is applied: the recorded WGS84 value is passed to the
 * provider unchanged. CGCS2000 and WGS84 are compatible at centimetre level
 * only under specific epoch and realisation conditions, which a secondary
 * source does not state, so this function must not claim a conversion.
 */
export function toProviderPosition(
  longitude: number,
  latitude: number
): { longitude: number; latitude: number } {
  return { longitude, latitude };
}

/** 过滤非法坐标：有限、在经纬度范围内；保留合法零值；按地点 ID 去重。 */
export function sanitizeMarkers(markers: MapMarker[]): MapMarker[] {
  const seen = new Set<string>();
  const out: MapMarker[] = [];
  for (const marker of markers) {
    if (seen.has(marker.placeId)) continue;
    const { longitude, latitude } = marker;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) continue;
    seen.add(marker.placeId);
    out.push(marker);
  }
  return out;
}

/** 从 SDK 的 bounds 对象/数组读取闭区间矩形；不可用或非法时返回 null。 */
export function readMapBounds(map: TiandituMap): MapBounds | null {
  const raw = map.getBounds?.() ?? map.getLngLatBounds?.();
  if (!raw) return null;

  let west: number | undefined;
  let south: number | undefined;
  let east: number | undefined;
  let north: number | undefined;

  if (Array.isArray(raw) && raw.length === 4) {
    [west, south, east, north] = raw as [number, number, number, number];
  } else if (typeof raw === "object") {
    const bounds = raw as TiandituBoundsLike;
    // 天地图 4.0 的 LngLatBounds 通常提供 getSouthWest()/getNorthEast()。
    const southWest = bounds.getSouthWest?.();
    const northEast = bounds.getNorthEast?.();
    const pointLng = (point: TiandituPointLike | undefined) => point?.getLng?.() ?? point?.lng;
    const pointLat = (point: TiandituPointLike | undefined) => point?.getLat?.() ?? point?.lat;

    west = bounds.getWest?.() ?? bounds.west ?? pointLng(southWest);
    south = bounds.getSouth?.() ?? bounds.south ?? pointLat(southWest);
    east = bounds.getEast?.() ?? bounds.east ?? pointLng(northEast);
    north = bounds.getNorth?.() ?? bounds.north ?? pointLat(northEast);
  }

  if (
    west === undefined ||
    south === undefined ||
    east === undefined ||
    north === undefined ||
    ![west, south, east, north].every(Number.isFinite)
  ) {
    return null;
  }
  if (west > east || south > north) return null;
  return { west, south, east, north };
}

let nextAttemptId = 1;
let activeAttemptId = 0;
let activePromise: Promise<TiandituNamespace> | null = null;

/** Removes provider scripts left behind by a failed attempt. */
function removeStaleScripts(): void {
  for (const node of Array.from(document.querySelectorAll<HTMLScriptElement>(SCRIPT_SELECTOR))) {
    node.remove();
  }
}

/**
 * Loads the official API script once per page session.
 *
 * A failed or timed-out attempt removes its script element, listeners, and
 * timer before rejecting, so a retry always creates a genuinely new request
 * rather than reusing a dead `<script>`. Callbacks from an earlier attempt
 * cannot settle a later promise: `settled` and the attempt id guard both.
 */
export function loadTiandituSdk(): Promise<TiandituNamespace> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new MapLoadError("sdk-error", "No browser document is available."));
  }
  if (window.T) return Promise.resolve(window.T);
  if (activePromise) return activePromise;

  removeStaleScripts();

  const attemptId = nextAttemptId++;

  const promise = new Promise<TiandituNamespace>((resolve, reject) => {
    let script: HTMLScriptElement | null = null;
    let timer: number | undefined;
    let settled = false;

    const settle = (error: MapLoadError | null) => {
      if (settled) return;
      settled = true;

      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      if (script) {
        script.removeEventListener("load", handleLoad);
        script.removeEventListener("error", handleError);
        if (error) script.remove();
        script = null;
      }
      if (activeAttemptId === attemptId) {
        activeAttemptId = 0;
        activePromise = null;
      }

      if (error) {
        reject(error);
      } else {
        resolve(window.T as TiandituNamespace);
      }
    };

    const handleLoad = () => {
      if (!window.T) {
        settle(new MapLoadError("sdk-error", "The provider script loaded but exposed no map API."));
        return;
      }
      settle(null);
    };

    const handleError = () => {
      settle(new MapLoadError("script-error", "The provider script could not be fetched."));
    };

    timer = window.setTimeout(() => {
      settle(
        new MapLoadError(
          "timeout",
          `No response from the map provider within ${LOAD_TIMEOUT_MS / 1000}s.`
        )
      );
    }, LOAD_TIMEOUT_MS);

    script = document.createElement("script");
    script.src = TIANDITU_SCRIPT_URL;
    script.async = true;
    script.dataset.mapProvider = "tianditu";
    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
    document.head.appendChild(script);
  });

  activeAttemptId = attemptId;
  activePromise = promise;
  return promise;
}

const VIEW_CHANGE_DEBOUNCE_MS = 250;
const PROGRAMMATIC_REASON_TIMEOUT_MS = 1_200;

export function createTiandituAdapter(loadSdk: TiandituSdkLoader = loadTiandituSdk): MapAdapter {
  let sdk: TiandituNamespace | null = null;
  let map: TiandituMap | null = null;
  let observer: ResizeObserver | null = null;
  let mounted: MapMarker[] = [];
  let pendingMarkers: MapMarker[] = [];
  let callbacks: MapCallbacks | null = null;
  let destroyed = false;
  let nextViewReason: "user" | "program" = "user";
  let reasonTimer: number | undefined;
  let viewTimer: number | undefined;
  let labelRetryTimer: number | undefined;
  const markerPositions = new Map<string, unknown>();
  const movementListeners: (() => void)[] = [];
  const zoomListeners: (() => void)[] = [];

  function emitViewChange(reason: "user" | "program") {
    if (!callbacks?.onViewChange || !map) return;
    const bounds = readMapBounds(map);
    if (!bounds) return;
    callbacks.onViewChange(bounds, reason);
  }

  function handleMapMove() {
    // centerAndZoom 常同时触发 zoomend 与 moveend；不要在第一个事件就消费
    // program 原因。等防抖窗口结束上报后再复位，避免第二个事件误报为 user。
    const reason = nextViewReason;
    if (viewTimer !== undefined) window.clearTimeout(viewTimer);
    viewTimer = window.setTimeout(() => {
      emitViewChange(reason);
      if (reason === "program") {
        nextViewReason = "user";
        if (reasonTimer !== undefined) {
          window.clearTimeout(reasonTimer);
          reasonTimer = undefined;
        }
      }
    }, VIEW_CHANGE_DEBOUNCE_MS);
  }

  function markProgrammaticMove() {
    nextViewReason = "program";
    if (reasonTimer !== undefined) window.clearTimeout(reasonTimer);
    reasonTimer = window.setTimeout(() => {
      nextViewReason = "user";
      reasonTimer = undefined;
    }, PROGRAMMATIC_REASON_TIMEOUT_MS);
  }

  function currentZoom(): number {
    try {
      const zoom = map?.getZoom?.();
      return typeof zoom === "number" && Number.isFinite(zoom) ? zoom : 4;
    } catch {
      return 4;
    }
  }

  function addPlaceMarker(mapInstance: TiandituMap, namespace: TiandituNamespace, item: MapMarker) {
    const point = toProviderPosition(item.longitude, item.latitude);
    const lnglat = new namespace.LngLat(point.longitude, point.latitude);
    const marker = new namespace.Marker(lnglat);
    marker.addEventListener("click", () => callbacks?.onMarkerClick(item.placeId));
    mapInstance.addOverLay(marker);
    markerPositions.set(item.placeId, lnglat);
  }

  function renderMarkers() {
    if (!map || !sdk) return;
    const result = clusterMarkers(mounted, currentZoom());
    try {
      map.clearOverLays?.();
    } catch {
      /* provider cleanup is best effort */
    }
    markerPositions.clear();

    for (const entry of result.entries) {
      if (entry.kind === "place") {
        addPlaceMarker(map, sdk, entry.marker);
        continue;
      }
      const { cluster } = entry;
      const lnglat = new sdk.LngLat(cluster.longitude, cluster.latitude);
      const expand = () => {
        const nextZoom = Math.min(MAX_CLUSTER_ZOOM, currentZoom() + 2);
        markProgrammaticMove();
        map?.centerAndZoom(lnglat, nextZoom);
      };
      const marker = new sdk.Marker(lnglat);
      marker.addEventListener("click", expand);
      map.addOverLay(marker);
      if (sdk.Label) {
        try {
          const label = new sdk.Label({ text: String(cluster.count), position: lnglat });
          // T.Label 若自行拦截点击，也绑定同一个展开动作。
          label.addEventListener?.("click", expand);
          map.addOverLay(label);
        } catch {
          /* provider label is optional */
        }
      }
    }
  }

  return {
    async mount(container: HTMLElement, nextCallbacks: MapCallbacks) {
      const loaded = await loadSdk();
      // An unmount during loading must not create a map on a dead container.
      if (destroyed) return;
      sdk = loaded;
      callbacks = nextCallbacks;

      map = new sdk.Map(container);
      const view = computeView([]);
      map.centerAndZoom(new sdk.LngLat(view.longitude, view.latitude), view.zoom);

      if (callbacks.onViewChange) {
        const listener = () => handleMapMove();
        movementListeners.push(listener);
        try {
          map.addEventListener?.("moveend", listener);
          map.addEventListener?.("zoomend", listener);
        } catch {
          /* provider events are best effort */
        }
      }

      // 缩放跨越聚合边界时重建标记层（T40）。
      const zoomListener = () => renderMarkers();
      zoomListeners.push(zoomListener);
      try {
        map.addEventListener?.("zoomend", zoomListener);
      } catch {
        /* provider events are best effort */
      }

      // T.Label 由主脚本后追加的组件脚本定义；首次加载可能尚未就绪，
      // 短延迟重绘一次，避免首屏簇没有计数（之后缩放也会重绘）。
      if (!sdk.Label) {
        labelRetryTimer = window.setTimeout(() => {
          labelRetryTimer = undefined;
          if (!destroyed) renderMarkers();
        }, 500);
      }

      // The provider measures its container once. A window resize, a font that
      // settles late, or a panel that grows would otherwise leave tiles loaded
      // for the old box. jsdom has no ResizeObserver, so this stays optional.
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          try {
            map?.checkResize?.();
          } catch {
            /* provider resize is best effort */
          }
        });
        observer.observe(container);
      }

      if (pendingMarkers.length > 0) {
        mounted = pendingMarkers;
        pendingMarkers = [];
        renderMarkers();
        const view = computeView(mounted);
        map.centerAndZoom(new sdk.LngLat(view.longitude, view.latitude), view.zoom);
      }
    },

    setMarkers(list: MapMarker[]) {
      mounted = sanitizeMarkers(list);
      if (!map || !sdk) {
        pendingMarkers = mounted;
        return;
      }
      renderMarkers();
    },

    setSelected(placeId: string | null) {
      // 天地图 4.0 的 Marker 高亮依赖自定义图标；未验证前不改标记外观。
      // 列表高亮与预览由页面负责（T39），此方法保留在接口中供后续实现。
      void placeId;
    },

    focus(placeId: string, zoom?: number) {
      if (!map || !sdk) return;
      const raw = mounted.find((item) => item.placeId === placeId);
      const lnglat =
        markerPositions.get(placeId) ?? (raw ? new sdk.LngLat(raw.longitude, raw.latitude) : null);
      if (!lnglat) return;
      markProgrammaticMove();
      if (zoom !== undefined) {
        map.centerAndZoom(lnglat, zoom);
      } else if (!markerPositions.has(placeId)) {
        // 目标仍在簇内：放大到不再聚合的级别，使其成为独立标记。
        map.centerAndZoom(lnglat, MAX_CLUSTER_ZOOM);
      } else if (map.panTo) {
        map.panTo(lnglat);
      } else {
        map.centerAndZoom(lnglat, 13);
      }
    },

    setView(longitude: number, latitude: number, zoom: number) {
      if (!map || !sdk) return;
      markProgrammaticMove();
      map.centerAndZoom(new sdk.LngLat(longitude, latitude), zoom);
    },

    fitBounds(bounds: MapBounds) {
      if (!map || !sdk) return;
      markProgrammaticMove();
      const view = viewForBounds(bounds);
      map.centerAndZoom(new sdk.LngLat(view.longitude, view.latitude), view.zoom);
    },

    fit() {
      if (!map || !sdk) return;
      markProgrammaticMove();
      const view = computeView(mounted);
      map.centerAndZoom(new sdk.LngLat(view.longitude, view.latitude), view.zoom);
    },

    getBounds() {
      if (!map) return null;
      return readMapBounds(map);
    },

    destroy() {
      destroyed = true;
      if (viewTimer !== undefined) window.clearTimeout(viewTimer);
      if (reasonTimer !== undefined) window.clearTimeout(reasonTimer);
      if (labelRetryTimer !== undefined) window.clearTimeout(labelRetryTimer);
      viewTimer = undefined;
      reasonTimer = undefined;
      labelRetryTimer = undefined;

      for (const listener of movementListeners) {
        try {
          map?.removeEventListener?.("moveend", listener);
          map?.removeEventListener?.("zoomend", listener);
        } catch {
          /* provider cleanup is best effort */
        }
      }
      movementListeners.length = 0;
      for (const listener of zoomListeners) {
        try {
          map?.removeEventListener?.("zoomend", listener);
        } catch {
          /* provider cleanup is best effort */
        }
      }
      zoomListeners.length = 0;

      observer?.disconnect();
      observer = null;
      try {
        map?.clearOverLays?.();
      } catch {
        /* provider cleanup is best effort */
      }
      try {
        map?.destroy?.();
      } catch {
        /* provider cleanup is best effort */
      }
      map = null;
      sdk = null;
      callbacks = null;
      mounted = [];
      pendingMarkers = [];
      markerPositions.clear();
    },
  };
}
