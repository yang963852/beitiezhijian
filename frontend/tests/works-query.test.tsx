/**
 * useWorks 是作品响应的唯一解析点（T13 §4.1 / §9.1）：
 * 裸数组与分页信封都必须归一化为 WorkListResult，其他页面不再自行判断形态。
 */

import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWorks } from "../src/api/queries";

const works = [
  {
    id: "w1",
    title_zh: "曹全碑",
    title_en: null,
    study_category: "bei",
    dynasty_id: "eastern-han",
    dynasty_qualifier: null,
    composition_date: {},
    script: "隶书",
    object_count: 2,
    surviving_object_count: 1,
    collections: [],
  },
];

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useWorks response normalization", () => {
  it("wraps a bare array for legacy requests without page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(works)));

    const { result } = renderHook(() => useWorks({ limit: 100 }), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({
      items: works,
      total: 1,
      page: 1,
      limit: 100,
      paged: false,
    });
  });

  it("passes the paginated envelope through and marks it paged", async () => {
    const envelope = { items: works, total: 187, page: 2, limit: 50 };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(envelope)));

    const { result } = renderHook(() => useWorks({ page: 2, limit: 50 }), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({ ...envelope, paged: true });
    const called = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(called).toContain("page=2");
    expect(called).toContain("limit=50");
  });

  it("falls back to the actual row count when a bare request has no limit", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(works)));

    const { result } = renderHook(() => useWorks(), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.limit).toBe(1);
    expect(result.current.data?.total).toBe(1);
  });
});
