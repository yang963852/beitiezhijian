/**
 * 地图面板：将地图 SDK 挂载到容器中，或在无密钥/无 SDK 时保持纯列表可用。
 * 地图对站点是可选的：无密钥时自动降级，地点检索不受影响。
 *
 * 生命周期：每个 places 数组对应一个适配器。普通重渲染不重新运行此 effect；
 * 地点集合替换（重新获取 / 筛选变更）时重新挂载。
 * 不可用（无密钥 / 无坐标）从 props 推导；仅异步挂载是状态化的。
 */

import { useEffect, useRef, useState } from "react";
import { createTiandituAdapter, toMapFailure } from "./tianditu";
import { mapIsConfigured } from "./config";
import type { MapFailure, MapMarker } from "./types";
import type { PlaceSummary } from "../../api/client";

/** 地图面板组件 */
export function AtlasMap({
  places,
  selectedPlaceId,
  onSelectPlace,
  loading,
}: {
  places: PlaceSummary[];
  selectedPlaceId: string | null;
  onSelectPlace: (id: string) => void;
  loading: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<ReturnType<typeof createTiandituAdapter> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | MapFailure | null>(null);

  const markers: MapMarker[] = places
    .filter((p) => p.longitude !== null && p.latitude !== null)
    .map((p) => ({
      placeId: p.id,
      longitude: p.longitude as number,
      latitude: p.latitude as number,
      label: p.name_zh,
    }));

  const staticFailure: MapFailure | null = !mapIsConfigured
    ? { code: "missing-key", message: "未配置地图密钥" }
    : markers.length === 0
      ? { code: "missing-key", message: "无坐标地点" }
      : null;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || markers.length === 0 || !mapIsConfigured) return;

    let cancelled = false;
    const adapter = createTiandituAdapter();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount per place set
  }, [places]);

  if (staticFailure?.message === "无坐标地点") {
    return (
      <div className="map-panel">
        <p className="map-hint">{loading ? "地图加载中…" : "无坐标地点，地图不可用。"}</p>
      </div>
    );
  }

  const asyncFailure: MapFailure | null =
    status !== null && status !== "loading" && status !== "ready" ? status : null;
  const noKey =
    (asyncFailure ?? staticFailure)?.code === "missing-key" &&
    (asyncFailure ?? staticFailure)?.message === "未配置地图密钥";

  return (
    <div className="map-panel">
      <div ref={containerRef} className="map-container" data-testid="atlas-map" />
      {status !== "ready" && status !== null && (
        <div className="map-status" role="status">
          {status === "loading" ? "地图加载中…" : (status as MapFailure).message}
        </div>
      )}
      <span className="map-attribution">天地图</span>
      {noKey && <p className="map-hint">未配置地图密钥，地点列表仍可浏览。</p>}
    </div>
  );
}
