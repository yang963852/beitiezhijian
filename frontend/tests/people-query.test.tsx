/**
 * T57：usePeople 是人物列表响应的唯一解析点（T16 §3.2）。
 * 旧调用（无 page）返回裸数组，新调用（带 page）返回分页信封；
 * 页面只消费统一后的 PersonListResult。
 */

import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePeople } from "../src/api/queries";

const people = [
  {
    id: "cai-xiang",
    title_zh: "蔡襄",
    title_en: "Cai Xiang",
    aliases: ["君谟"],
    dynasty_id: "northern-song",
    state: "reviewed",
    calligrapher_state: "documented",
    roles: ["calligrapher"],
    attributed_work_count: 2,
    attributed_object_count: 0,
    works_preview: [
      {
        id: "wan-an-qiao-ji",
        title_zh: "万安桥记",
        title_en: null,
        role: "calligrapher",
        certainty: "documented",
      },
    ],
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

describe("usePeople response normalization", () => {
  it("wraps a bare array for legacy requests without page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(people)));

    const { result } = renderHook(() => usePeople({ scope: "calligrapher" }), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({
      items: people,
      total: 1,
      page: 1,
      limit: 1,
      paged: false,
    });
  });

  it("passes the paginated envelope through and marks it paged", async () => {
    const envelope = { items: people, total: 37, page: 2, limit: 20 };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(envelope)));

    const { result } = renderHook(() => usePeople({ scope: "calligrapher", page: 2, limit: 20 }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({ ...envelope, paged: true });
    const called = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(called).toContain("scope=calligrapher");
    expect(called).toContain("page=2");
    expect(called).toContain("limit=20");
  });

  it("keeps the new calligrapher fields available to the page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(people)));

    const { result } = renderHook(() => usePeople(), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.items[0].calligrapher_state).toBe("documented");
    expect(result.current.data?.items[0].works_preview[0].id).toBe("wan-an-qiao-ji");
  });
});
