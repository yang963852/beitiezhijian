/**
 * 地图标记聚合（T40）：不依赖第三方插件或空间数据库。
 *
 * 按当前缩放级别把地点分到经纬度网格；网格内 >=2 个地点生成一个簇，
 * 否则保留单点。计数单位是“去重后的地点 ID”，与实物数无关。
 * 缩放达到 MAX_CLUSTER_ZOOM 后不再聚合，重合地点由列表逐项选择。
 *
 * 纯函数，无 SDK 依赖，便于在无地图 Key 的环境中验证计数守恒。
 */

import type { MapMarker } from "./types";

/** 达到该缩放级别后逐点显示；重合地点通过列表选择。 */
export const MAX_CLUSTER_ZOOM = 12;

export interface MapCluster {
  id: string;
  longitude: number;
  latitude: number;
  placeIds: string[];
  count: number;
}

export type ClusterEntry =
  { kind: "place"; marker: MapMarker } | { kind: "cluster"; cluster: MapCluster };

export interface ClusterResult {
  entries: ClusterEntry[];
  /** 可绘制地点数（已按 ID 去重、过滤非法坐标）。 */
  placeCount: number;
  clusterCount: number;
}

/** 与约 60px 屏幕半径对应的经纬度网格边长（世界宽度 256 * 2^zoom）。 */
function cellSize(zoom: number): number {
  const safeZoom = Math.min(18, Math.max(0, zoom));
  return 84.375 / 2 ** safeZoom;
}

function valid(marker: MapMarker): boolean {
  return (
    Number.isFinite(marker.longitude) &&
    Number.isFinite(marker.latitude) &&
    marker.longitude >= -180 &&
    marker.longitude <= 180 &&
    marker.latitude >= -90 &&
    marker.latitude <= 90
  );
}

/**
 * 计算当前缩放下的聚合结果。
 * 输入中的重复地点 ID 只计一次；非法坐标被丢弃。
 */
export function clusterMarkers(markers: MapMarker[], zoom: number): ClusterResult {
  const seen = new Set<string>();
  const unique: MapMarker[] = [];
  for (const marker of markers) {
    if (seen.has(marker.placeId) || !valid(marker)) continue;
    seen.add(marker.placeId);
    unique.push(marker);
  }

  if (zoom >= MAX_CLUSTER_ZOOM || unique.length === 0) {
    return {
      entries: unique.map((marker) => ({ kind: "place" as const, marker })),
      placeCount: unique.length,
      clusterCount: 0,
    };
  }

  const size = cellSize(zoom);
  const groups = new Map<string, MapMarker[]>();
  for (const marker of unique) {
    const key = `${Math.floor(marker.longitude / size)}:${Math.floor(marker.latitude / size)}`;
    const group = groups.get(key);
    if (group) group.push(marker);
    else groups.set(key, [marker]);
  }

  const entries: ClusterEntry[] = [];
  let clusterCount = 0;
  for (const group of groups.values()) {
    if (group.length === 1) {
      entries.push({ kind: "place", marker: group[0] as MapMarker });
      continue;
    }
    const placeIds = group.map((marker) => marker.placeId).sort();
    const longitude = group.reduce((sum, marker) => sum + marker.longitude, 0) / group.length;
    const latitude = group.reduce((sum, marker) => sum + marker.latitude, 0) / group.length;
    entries.push({
      kind: "cluster",
      cluster: {
        id: `cluster:${placeIds[0]}#${placeIds.length}`,
        longitude,
        latitude,
        placeIds,
        count: placeIds.length,
      },
    });
    clusterCount += 1;
  }

  return { entries, placeCount: unique.length, clusterCount };
}
