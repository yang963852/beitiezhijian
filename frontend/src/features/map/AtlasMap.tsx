/**
 * 地图面板：将地图 SDK 挂载到容器中，或在无密钥/无 SDK 时保持纯列表可用。
 * 地图对站点是可选的：无密钥时自动降级，地点检索不受影响。
 *
 * 生命周期：每个 places 数组对应一个适配器。普通重渲染不重新运行此 effect；
 * 地点集合替换（重新获取 / 筛选变更）或用户点击重试时重新挂载。
 * 不可用（无密钥 / 无坐标）从 props 推导；仅异步挂载是状态化的。
 * T38 将把初始化与标记更新分离，届时不再按 places 整体重建。
 */

import { useEffect, useRef, useState } from "react";
import { createTiandituAdapter, toMapFailure } from "./tianditu";
import { mapIsConfigured } from "./config";
import type { MapFailure, MapMarker } from "./types";
import type { PlaceSummary } from "../../api/client";
import { useLocale } from "../../i18n/use-locale";

/** 地图面板组件 */
export function AtlasMap({
  places,
  selectedPlaceId,
  onSelectPlace,
  loading,
  configured = mapIsConfigured,
  adapterFactory = createTiandituAdapter,
}: {
  places: PlaceSummary[];
  selectedPlaceId: string | null;
  onSelectPlace: (id: string) => void;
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

  const markers: MapMarker[] = places
    .filter((p) => p.longitude !== null && p.latitude !== null)
    .map((p) => ({
      placeId: p.id,
      longitude: p.longitude as number,
      latitude: p.latitude as number,
      label: locale === "zh" ? p.name_zh : (p.name_en ?? p.name_zh),
    }));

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

  useEffect(() => {
    const container = containerRef.current;
    if (!container || markers.length === 0 || !configured) return;

    let cancelled = false;
    const adapter = adapterFactory();
    adapterRef.current = adapter;
    setStatus("loading");

    adapter
      .mount(container, markers, { onMarkerClick: onSelectPlace })
      .then(() => {
        if (cancelled) return;
        setStatus("ready");
        if (selectedPlaceId) adapter.focus(selectedPlaceId);
      })
      .catch((error: unknown) => {
        if (!cancelled) setStatus(toMapFailure(error));
      });

    return () => {
      cancelled = true;
      adapter.destroy();
      adapterRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount per place set / retry
  }, [places, retryNonce, configured, adapterFactory]);

  if (staticFailure?.code === "missing-coordinates") {
    return (
      <div className="map-panel">
        <p className="map-hint">{loading ? t.mapLoading : t.mapNoCoordinatesHint}</p>
      </div>
    );
  }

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
    </div>
  );
}
