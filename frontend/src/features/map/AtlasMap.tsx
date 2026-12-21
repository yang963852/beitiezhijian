/**
 * 地图面板：将地图 SDK 挂载到容器中，或在无密钥/无 SDK 时保持纯列表可用。
 * 地图对站点是可选的：无密钥时自动降级，地点检索不受影响。
 *
 * 生命周期（T38）：地图实例只 mount 一次；切换地区时按新结果调整视野；
 * 选中变化只 setSelected。一次性请求（focus/view/fit）用 nonce 消费，
 * 不在地图重试/重建后重复执行。失败重试由用户点击触发。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createTiandituAdapter, toMapFailure } from "./tianditu";
import { computeView } from "./view";
import { DEFAULT_VIEW, mapIsConfigured } from "./config";
import type { MapBounds, MapFailure, MapMarker } from "./types";
import type { PlaceSummary } from "../../api/client";
import { useLocale } from "../../i18n/use-locale";
import { entityName } from "../../lib/localized";

interface ViewRequest {
  longitude: number;
  latitude: number;
  zoom: number;
  nonce: number;
  /** 发起定位时的筛选签名；用户已改变筛选时丢弃。 */
  intent?: string;
}

/** 地图面板组件 */
export function AtlasMap({
  places,
  region,
  regionPlaces,
  selectedPlaceId,
  onSelectPlace,
  onViewChange,
  focusPlaceId,
  focusNonce,
  viewRequest,
  intentSignature,
  fitNonce,
  bounds,
  loading,
  configured = mapIsConfigured,
  adapterFactory = createTiandituAdapter,
}: {
  places: PlaceSummary[];
  /** 空串表示全国。单独传递未筛类型的地点，零结果也能定位到所选地区。 */
  region?: string;
  regionPlaces?: PlaceSummary[];
  selectedPlaceId: string | null;
  onSelectPlace: (id: string) => void;
  onViewChange?: (bounds: MapBounds, reason: "user" | "program") => void;
  /** 列表点选时请求聚焦的地点；marker 点选不传，避免地图无谓移动。 */
  focusPlaceId?: string | null;
  focusNonce?: number;
  /** 定位结果只移动视野，不写 URL；由页面提供。 */
  viewRequest?: ViewRequest | null;
  /** 当前筛选签名，用于丢弃迟到的定位视野请求。 */
  intentSignature?: string;
  /** 清除区域搜索后请求一次 fit（不改变选中）。 */
  fitNonce?: number;
  /** URL/界面中的区域矩形；深链接与刷新时按它设置视野。 */
  bounds?: MapBounds | null;
  loading: boolean;
  /** 测试或受控环境可覆盖；生产默认读取 VITE_TIANDITU_KEY。 */
  configured?: boolean;
  adapterFactory?: typeof createTiandituAdapter;
}) {
  const { t, locale } = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<ReturnType<typeof createTiandituAdapter> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | MapFailure | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const markers: MapMarker[] = useMemo(
    () =>
      places
        .filter((p) => p.longitude !== null && p.latitude !== null)
        .map((p) => ({
          placeId: p.id,
          longitude: p.longitude as number,
          latitude: p.latitude as number,
          label: entityName(p, locale),
        })),
    [places, locale]
  );

  // 回调与最新数据用 ref 保存，避免它们变化时重建地图实例。
  // ref 只在 effect 中同步，不在渲染期写入。
  const markersRef = useRef(markers);
  const regionRef = useRef(region);
  const selectedRef = useRef(selectedPlaceId);
  const onSelectRef = useRef(onSelectPlace);
  const onViewChangeRef = useRef(onViewChange);
  const appliedMarkersRef = useRef<MapMarker[] | null>(null);
  const appliedRegionRef = useRef<string | undefined>(undefined);
  const initialFitRef = useRef(false);
  const pendingInitialSelectionRef = useRef<string | null>(null);
  const pendingFitRef = useRef(false);
  const appliedFocusNonceRef = useRef(0);
  const appliedViewNonceRef = useRef(0);
  const appliedFitNonceRef = useRef(0);
  const boundsKeyRef = useRef<string | null>(null);

  useEffect(() => {
    markersRef.current = markers;
    regionRef.current = region;
    selectedRef.current = selectedPlaceId;
    onSelectRef.current = onSelectPlace;
    onViewChangeRef.current = onViewChange;
  }, [markers, region, selectedPlaceId, onSelectPlace, onViewChange]);

  /** 地图失败文案按 code 本地化；适配器原始英文消息不直接展示。 */
  function failureText(failure: MapFailure): string {
    switch (failure.code) {
      case "missing-key":
        return t.mapMissingKey;
      case "missing-coordinates":
        return t.mapMissingCoordinates;
      case "script-error":
        return t.mapScriptError;
      case "timeout":
        return t.mapTimeout;
      default:
        return t.mapSdkError;
    }
  }

  // 初始化：只要配置可用且容器存在就 mount 一次；筛选期间数据短暂为空
  // 也不销毁实例（T38），标记层由后续 setMarkers 更新。
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !configured) return;

    let cancelled = false;
    const adapter = adapterFactory();
    adapterRef.current = adapter;
    setStatus("loading");

    adapter
      .mount(container, {
        onMarkerClick: (id) => onSelectRef.current(id),
        onViewChange: (boundsValue, reason) => onViewChangeRef.current?.(boundsValue, reason),
      })
      .then(() => {
        if (cancelled) return;
        adapter.setMarkers(markersRef.current);
        adapter.setSelected(selectedRef.current);
        const selected = selectedRef.current;
        const hasSelectedMarker =
          selected !== null && markersRef.current.some((marker) => marker.placeId === selected);
        if (selected && hasSelectedMarker) {
          adapter.focus(selected);
          initialFitRef.current = true;
          pendingInitialSelectionRef.current = null;
        } else if (selected) {
          // 深链接的选中点尚未出现在当前结果中（数据未到/无坐标）：
          // 等标记到达后再聚焦；在此之前不要用首帧 fit 覆盖。
          pendingInitialSelectionRef.current = selected;
          initialFitRef.current = false;
        } else if (regionRef.current === undefined) {
          adapter.fit();
          initialFitRef.current = markersRef.current.length > 0;
        }
        appliedMarkersRef.current = markersRef.current;
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!cancelled) setStatus(toMapFailure(error));
      });

    return () => {
      cancelled = true;
      adapter.destroy();
      adapterRef.current = null;
      appliedMarkersRef.current = null;
      appliedRegionRef.current = undefined;
      initialFitRef.current = false;
      pendingInitialSelectionRef.current = null;
      pendingFitRef.current = false;
      boundsKeyRef.current = null;
    };
  }, [configured, adapterFactory, retryNonce]);

  // 标记更新：同一实例上替换标记层，不重建、不改变视野。
  useEffect(() => {
    if (status !== "ready" || !adapterRef.current) return;
    if (appliedMarkersRef.current === markers) return;
    adapterRef.current.setMarkers(markers);
    appliedMarkersRef.current = markers;
  }, [markers, status]);

  // 深链接选中点：标记到达后再聚焦一次；选中已变化或点不可绘制则取消。
  useEffect(() => {
    const pending = pendingInitialSelectionRef.current;
    if (!pending || status !== "ready" || !adapterRef.current) return;
    if (selectedRef.current !== pending) {
      pendingInitialSelectionRef.current = null;
      return;
    }
    if (markers.some((marker) => marker.placeId === pending)) {
      adapterRef.current.focus(pending);
      initialFitRef.current = true;
      pendingInitialSelectionRef.current = null;
    } else if (markers.length > 0) {
      // 选中点不在可绘制集合（无坐标/无效 ID）：交给首帧 fit 展示结果。
      pendingInitialSelectionRef.current = null;
    }
  }, [markers, status]);

  // 只消费已加载的地区变化，包含浏览器前进/后退和上次地区恢复。
  // 变更实物类型、切换语言或后台刷新时，保留读者自己移动后的视野。
  useEffect(() => {
    const map = adapterRef.current;
    if (!map || status !== "ready" || loading || region === undefined) return;
    if (appliedRegionRef.current === region) return;
    appliedRegionRef.current = region;
    if (bounds || selectedPlaceId) return;
    initialFitRef.current = true;
    if (region && markers.length) {
      map.fit();
      return;
    }
    const points = regionPlaces?.flatMap(({ longitude, latitude }) =>
      longitude == null || latitude == null ? [] : [{ longitude, latitude }]
    );
    // 香港尚无可绘制的馆藏点。只移动城市视野，绝不据此添加馆藏标记。
    const view = !region
      ? DEFAULT_VIEW
      : points?.length
        ? computeView(points)
        : region === "hong-kong"
          ? { longitude: 114.17, latitude: 22.32, zoom: 10 }
          : null;
    if (view) map.setView(view.longitude, view.latitude, view.zoom);
  }, [bounds, loading, markers, region, regionPlaces, selectedPlaceId, status]);

  // 首次数据到达时 fit 一次；显式 bounds/定位/深链接 focus 会阻止它。
  useEffect(() => {
    if (status !== "ready" || !adapterRef.current || markers.length === 0) return;
    if (initialFitRef.current || pendingInitialSelectionRef.current) return;
    initialFitRef.current = true;
    adapterRef.current.fit();
  }, [markers, status]);

  // 一次性请求的 nonce 消费：重试/重建后不重复执行旧请求。
  useEffect(() => {
    if (!fitNonce || fitNonce === appliedFitNonceRef.current) return;
    appliedFitNonceRef.current = fitNonce;
    pendingFitRef.current = true;
  }, [fitNonce]);

  // 清除区域搜索后的 fit 必须等恢复后的结果到达（loading=false 且非空），
  // 否则会对旧的/空的标记层 fit，之后又不再 fit。
  useEffect(() => {
    if (!pendingFitRef.current) return;
    if (status !== "ready" || !adapterRef.current || loading) return;
    pendingFitRef.current = false;
    initialFitRef.current = true;
    adapterRef.current.fit();
  }, [fitNonce, markers, status, loading]);

  // 选中变化：只更新高亮状态；列表点选通过 focusNonce 显式请求聚焦。
  useEffect(() => {
    if (status !== "ready" || !adapterRef.current) return;
    adapterRef.current.setSelected(selectedPlaceId);
  }, [selectedPlaceId, status]);

  useEffect(() => {
    if (!focusPlaceId || !focusNonce || focusNonce === appliedFocusNonceRef.current) return;
    if (status !== "ready" || !adapterRef.current) return;
    appliedFocusNonceRef.current = focusNonce;
    adapterRef.current.focus(focusPlaceId);
    initialFitRef.current = true;
    pendingInitialSelectionRef.current = null;
  }, [focusPlaceId, focusNonce, status]);

  useEffect(() => {
    if (!viewRequest || status !== "ready" || !adapterRef.current) return;
    if (viewRequest.nonce === appliedViewNonceRef.current) return;
    appliedViewNonceRef.current = viewRequest.nonce;
    if (viewRequest.intent && intentSignature && viewRequest.intent !== intentSignature) {
      // 用户已改变筛选/选中：丢弃迟到的定位视野。
      return;
    }
    adapterRef.current.setView(viewRequest.longitude, viewRequest.latitude, viewRequest.zoom);
    initialFitRef.current = true;
    pendingInitialSelectionRef.current = null;
  }, [viewRequest, intentSignature, status]);

  // bounds 深链接/刷新：按矩形设置视野（优先级低于 place）。
  useEffect(() => {
    if (!bounds) {
      boundsKeyRef.current = null;
      return;
    }
    if (status !== "ready" || !adapterRef.current) return;
    const key = [bounds.west, bounds.south, bounds.east, bounds.north].join(",");
    if (boundsKeyRef.current === key) return;
    boundsKeyRef.current = key;
    if (selectedRef.current) return; // 显式 place 优先于 bounds
    adapterRef.current.fitBounds(bounds);
    initialFitRef.current = true;
    pendingInitialSelectionRef.current = null;
  }, [bounds, status]);

  const effectiveFailure: MapFailure | null =
    status !== null && status !== "loading" && status !== "ready" ? status : null;
  const noKey = !configured;
  const retryable =
    effectiveFailure !== null &&
    ["script-error", "timeout", "sdk-error"].includes(effectiveFailure.code);
  const showNoCoordinatesHint = configured && markers.length === 0 && effectiveFailure === null;

  return (
    <div className="map-panel">
      <div ref={containerRef} className="map-container" data-testid="atlas-map" />
      {status !== "ready" && status !== null && (
        <div className="map-status" role="status">
          <span>{status === "loading" ? t.mapLoading : failureText(status as MapFailure)}</span>
          {retryable && (
            <button
              type="button"
              onClick={() => {
                setStatus("loading");
                setRetryNonce((nonce) => nonce + 1);
              }}
              className="ml-2 font-kai text-accent-strong hover:underline"
            >
              {t.retry}
            </button>
          )}
        </div>
      )}
      <span className="map-attribution">{t.mapAttribution}</span>
      {noKey && (
        <p className="map-offline font-kai" role="status">
          <span className="glass">{t.mapMissingKeyHint}</span>
        </p>
      )}
      {showNoCoordinatesHint && (
        <p className="map-hint">
          {loading || status === "loading" ? t.mapLoading : t.mapNoCoordinatesHint}
        </p>
      )}
    </div>
  );
}
