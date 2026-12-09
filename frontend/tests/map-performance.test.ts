/**
 * T43 纯函数微基准：只测量“标记过滤 + 网格聚合”的 JS 耗时。
 *
 * 这不是端到端地图性能验收：SDK 下载、瓦片、接口与首帧必须在真实浏览器
 * 与地图 Key 下测量。默认静默；设置 MAP_BENCH=1 时打印合成样本结果。
 */

import { describe, expect, it } from "vitest";
import { clusterMarkers } from "../src/features/map/cluster";
import type { MapMarker } from "../src/features/map/types";

function createMarkers(count: number): MapMarker[] {
  let seed = 20261209;
  const random = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 2 ** 32;
  };
  return Array.from({ length: count }, (_, index) => ({
    placeId: `p${index}`,
    // 中国范围近似：经度 75–135，纬度 18–53。
    longitude: 75 + random() * 60,
    latitude: 18 + random() * 35,
    label: `p${index}`,
  }));
}

function drawn(result: ReturnType<typeof clusterMarkers>): number {
  return result.entries.reduce(
    (sum, entry) => sum + (entry.kind === "cluster" ? entry.cluster.count : 1),
    0
  );
}

describe("map marker/cluster synthetic benchmark", () => {
  it("conserves counts and reports pure JS timings when enabled", () => {
    const sizes = [100, 500, 1_000, 5_000];
    const zooms = [4, 8, 12];
    const rows: string[] = [];

    for (const size of sizes) {
      const markers = createMarkers(size);
      for (const zoom of zooms) {
        // 预热一次，再重复 10 次取平均。
        clusterMarkers(markers, zoom);
        const started = performance.now();
        let result = clusterMarkers(markers, zoom);
        for (let index = 0; index < 9; index += 1) {
          result = clusterMarkers(markers, zoom);
        }
        const elapsed = (performance.now() - started) / 10;
        expect(drawn(result)).toBe(size);
        rows.push(`| ${size} | ${zoom} | ${elapsed.toFixed(2)} ms | ${result.clusterCount} |`);
      }
    }

    if (process.env.MAP_BENCH === "1") {
      console.log("| places | zoom | avg pure-JS time | clusters |");
      console.log("| ---: | ---: | ---: | ---: |");
      for (const row of rows) console.log(row);
    }
  });
});
