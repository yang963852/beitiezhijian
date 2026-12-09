/** T40：聚合计数守恒、去重、同坐标与缩放边界。 */

import { describe, expect, it } from "vitest";
import { clusterMarkers, MAX_CLUSTER_ZOOM } from "../src/features/map/cluster";
import type { MapMarker } from "../src/features/map/types";

function marker(id: string, longitude = 108.9, latitude = 34.3): MapMarker {
  return { placeId: id, longitude, latitude, label: id };
}

function drawn(result: ReturnType<typeof clusterMarkers>): number {
  return result.entries.reduce(
    (sum, entry) => sum + (entry.kind === "cluster" ? entry.cluster.count : 1),
    0
  );
}

describe("clusterMarkers", () => {
  it("returns nothing for empty input", () => {
    expect(clusterMarkers([], 4)).toEqual({ entries: [], placeCount: 0, clusterCount: 0 });
  });

  it("merges nearby places at low zoom and conserves the drawn count", () => {
    const markers = [marker("a"), marker("b", 108.91), marker("c", 108.92)];
    const result = clusterMarkers(markers, 4);

    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.kind).toBe("cluster");
    if (result.entries[0]?.kind === "cluster") {
      expect(result.entries[0].cluster.count).toBe(3);
      expect(result.entries[0].cluster.placeIds).toEqual(["a", "b", "c"]);
    }
    expect(drawn(result)).toBe(result.placeCount);
  });

  it("keeps distant places as singles and counts them separately", () => {
    const result = clusterMarkers([marker("a"), marker("b"), marker("far", 121.5, 31.2)], 4);

    expect(result.clusterCount).toBe(1);
    expect(drawn(result)).toBe(3);
    expect(result.entries.some((entry) => entry.kind === "place")).toBe(true);
  });

  it("deduplicates place ids and drops invalid coordinates", () => {
    const result = clusterMarkers(
      [
        marker("a"),
        marker("a"),
        marker("bad", Number.NaN),
        marker("out", 200, 34),
        marker("zero", 0, 0),
      ],
      4
    );

    expect(result.placeCount).toBe(2);
    expect(drawn(result)).toBe(2);
  });

  it("stops clustering at the maximum zoom so coincident places are selectable", () => {
    const result = clusterMarkers([marker("a"), marker("b")], MAX_CLUSTER_ZOOM);

    expect(result.clusterCount).toBe(0);
    expect(result.entries).toHaveLength(2);
    expect(result.entries.every((entry) => entry.kind === "place")).toBe(true);
  });

  it("uses a stable cluster id based on sorted place ids and count", () => {
    const first = clusterMarkers([marker("b"), marker("a")], 4);
    const second = clusterMarkers([marker("a"), marker("b")], 4);
    expect(first.entries[0]?.kind).toBe("cluster");
    expect(second.entries[0]?.kind).toBe("cluster");
    if (first.entries[0]?.kind === "cluster" && second.entries[0]?.kind === "cluster") {
      expect(first.entries[0].cluster.id).toBe(second.entries[0].cluster.id);
      expect(first.entries[0].cluster.id).toBe("cluster:a#2");
    }
  });
});
