import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api/client";

function mockResponse(body: unknown, init: ResponseInit = {}) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
      ...init,
    })
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("api client", () => {
  it("returns parsed JSON on success", async () => {
    global.fetch = mockResponse([{ id: "d1" }]);
    await expect(api.dynasties()).resolves.toEqual([{ id: "d1" }]);
    expect(global.fetch).toHaveBeenCalledWith("/api/dynasties", {
      headers: { Accept: "application/json" },
    });
  });

  it("sends query parameters in the URL", async () => {
    global.fetch = mockResponse([]);
    await api.works({ dynasty: "tang", q: "九成宫" });
    const calledWith = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(calledWith).toContain("dynasty=tang");
    expect(calledWith).toContain("q=");
  });

  it("throws ApiError with the backend detail on failure", async () => {
    global.fetch = mockResponse({ detail: "work abc not found" }, { status: 404 });
    await expect(api.work("abc")).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      message: "work abc not found",
    });
  });

  it("falls back to the status line when the error body is not JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response("gateway error", { status: 502 }));
    await expect(api.person("x")).rejects.toThrow("502");
  });

  it("reports a validation error for array error bodies", async () => {
    global.fetch = mockResponse({ detail: [{ msg: "bad input", loc: ["q"] }] }, { status: 422 });
    await expect(api.works({ q: "" })).rejects.toMatchObject({
      status: 422,
      message: "请求参数校验失败",
    });
  });

  it("localizes the validation error from the document language", async () => {
    document.documentElement.lang = "en";
    global.fetch = mockResponse({ detail: [{ msg: "bad input", loc: ["q"] }] }, { status: 422 });
    await expect(api.works({ q: "" })).rejects.toMatchObject({
      status: 422,
      message: "Invalid request parameters",
    });
    document.documentElement.lang = "zh-Hans";
  });
});
