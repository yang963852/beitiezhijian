/**
 * 地图面板：将地图 SDK 挂载到容器中，或在无密钥/无 SDK 时保持纯列表可用。
 * 地图对站点是可选的：无密钥时自动降级，地点检索不受影响。
 *
 * 生命周期（T38）：地图实例只在首次出现标记时 mount 一次；后续筛选只调用
 * setMarkers 替换标记层，保留中心与缩放。选中变化只调用 setSelected。
 * 失败重试由用户点击触发，重新 mount 一次。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createTiandituAdapter, toMapFailure } from "./tianditu";
import { mapIsConfigured } from "./config";
import type { MapBounds, MapFailure, MapMarker } from "./types";
import type { PlaceSummary } from "../../api/client";
import { useLocale } from "../../i18n/use-locale";

/** 地图面板组件 */
export function AtlasMap({
  places,
  selectedPlaceId,
  onSelectPlace,
  onViewChange,
  focusPlaceId,
  focusNonce,
  viewRequest,
  fitNonce,
  loading,
  configured = mapIsConfigured,
  adapterFactory = createTiandituAdapter,
}: {
  places: PlaceSummary[];
  selectedPlaceId: string | null;
  onSelectPlace: (id: string) => void;
  onViewChange?: (bounds: MapBounds, reason: "user" | "program") => void;
  /** 列表点选时请求聚焦的地点；marker 点选不传，避免地图无谓移动。 */
  focusPlaceId?: string | null;
  focusNonce?: number;
  /** 定位结果只移动视野，不写 URL；由页面提供。 */
  viewRequest?: { longitude: number; latitude: number; zoom: number; nonce: number } | null;
  /** 清除区域搜索后请求一次 fit（不改变选中）。 */
  fitNonce?: number;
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
          label: locale === "zh" ? p.name_zh : (p.name_en ?? p.name_zh),
        })),
    [places, locale]
  );

  // 回调与最新数据用 ref 保存，避免它们变化时重建地图实例。
  // ref 只在 effect 中同步，不在渲染期写入。
  const markersRef = useRef(markers);
  const selectedRef = useRef(selectedPlaceId);
  const onSelectRef = useRef(onSelectPlace);
  const onViewChangeRef = useRef(onViewChange);
  const appliedMarkersRef = useRef<MapMarker[] | null>(null);
  const initialFitRef = useRef(false);

  useEffect(() => {
    markersRef.current = markers;
    selectedRef.current = selectedPlaceId;
    onSelectRef.current = onSelectPlace;
    onViewChangeRef.current = onViewChange;
  }, [markers, selectedPlaceId, onSelectPlace, onViewChange]);

  const staticFailure: MapFailure | null = !configured
    ? { code: "missing-key", message: "" }
    : markers.length === 0
      ? { code: "missing-coordinates", message: "" }
      : null;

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
        onViewChange: (bounds, reason) => onViewChangeRef.current?.(bounds, reason),
      })
      .then(() => {
        if (cancelled) return;
        adapter.setMarkers(markersRef.current);
        adapter.setSelected(selectedRef.current);
        if (selectedRef.current) adapter.focus(selectedRef.current);
        else adapter.fit();
        initialFitRef.current = markersRef.current.length > 0 || Boolean(selectedRef.current);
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
      initialFitRef.current = false;
    };
  }, [configured, adapterFactory, retryNonce]);

  // 标记更新：同一实例上替换标记层，不重建、不改变视野。
  useEffect(() => {
    if (status !== "ready" || !adapterRef.current) return;
    if (appliedMarkersRef.current === markers) return;
    adapterRef.current.setMarkers(markers);
    appliedMarkersRef.current = markers;
  }, [markers, status]);

  // 首次数据到达时 fit 一次；之后的筛选与选中不自动移动视野。
  useEffect(() => {
    if (status !== "ready" || !adapterRef.current || markers.length === 0) return;
    if (initialFitRef.current) return;
    initialFitRef.current = true;
    if (!selectedRef.current) adapterRef.current.fit();
  }, [markers, status]);

  // 选中变化：只更新高亮状态；列表点选通过 focusNonce 显式请求聚焦。
  useEffect(() => {
    if (status !== "ready" || !adapterRef.current) return;
    adapterRef.current.setSelected(selectedPlaceId);
  }, [selectedPlaceId, status]);

  useEffect(() => {
    if (status !== "ready" || !focusPlaceId || !adapterRef.current) return;
    adapterRef.current.focus(focusPlaceId);
  }, [focusPlaceId, focusNonce, status]);

  useEffect(() => {
    if (status !== "ready" || !viewRequest || !adapterRef.current) return;
    adapterRef.current.setView(viewRequest.longitude, viewRequest.latitude, viewRequest.zoom);
  }, [viewRequest, status]);

  useEffect(() => {
    if (status !== "ready" || !fitNonce || !adapterRef.current) return;
    adapterRef.current.fit();
  }, [fitNonce, status]);

  const effectiveFailure: MapFailure | null =
    staticFailure ??
    (status !== null && status !== "loading" && status !== "ready" ? status : null);
  const noKey = effectiveFailure?.code === "missing-key";
  const retryable =
    effectiveFailure !== null &&
    ["script-error", "timeout", "sdk-error"].includes(effectiveFailure.code);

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
      {noKey && <p className="map-hint">{t.mapMissingKeyHint}</p>}
      {configured && markers.length === 0 && !noKey && (
        <p className="map-hint">{loading ? t.mapLoading : t.mapNoCoordinatesHint}</p>
      )}
    </div>
  );
}
