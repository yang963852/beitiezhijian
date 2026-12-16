/**
 * api/client 契约测试：成功响应解析、查询串拼接，以及网络中断、HTML 响应、
 * 非 JSON 错误体与校验错误数组的本地化 ApiError 包装。
 */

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
  it.each([
    ["zh-Hans", "服务器返回的数据格式有误，请稍后重试。"],
    ["en", "Unexpected response from the server. Please try again."],
  ])("localizes malformed successful responses in %s", async (lang, message) => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = lang;
    try {
      global.fetch = vi.fn().mockResolvedValue(new Response("<html>Unavailable</html>"));
      await expect(api.dynasties()).rejects.toMatchObject({
        name: "ApiError",
        status: 200,
        message,
      });
    } finally {
      document.documentElement.lang = previous;
    }
  });

  it("returns parsed JSON on success", async () => {
    global.fetch = mockResponse([{ id: "d1" }]);
    await expect(api.dynasties()).resolves.toEqual([{ id: "d1" }]);
    expect(global.fetch).toHaveBeenCalledWith("/api/dynasties", {
      headers: { Accept: "application/json" },
    });
  });

  it("reports a network error when the body stream fails after the headers", async () => {
    const response = new Response();
    vi.spyOn(response, "json").mockRejectedValue(new TypeError("interrupted"));
    global.fetch = vi.fn().mockResolvedValue(response);
    await expect(api.dynasties()).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      message: "网络连接失败，请稍后重试。",
    });
  });

  it("sends query parameters in the URL", async () => {
    global.fetch = mockResponse([]);
    await api.works({ dynasty: "tang", q: "九成宫" });
    const calledWith = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(calledWith).toContain("dynasty=tang");
    expect(calledWith).toContain("q=");
  });

  it("fetches region options", async () => {
    const body = { provinces: ["陕西"], cities: { 陕西: ["西安"] } };
    global.fetch = mockResponse(body);
    await expect(api.regions()).resolves.toEqual(body);
    expect(global.fetch).toHaveBeenCalledWith("/api/regions", {
      headers: { Accept: "application/json" },
    });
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

  it("converts a network rejection into a localized ApiError without a class name", async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api.dynasties()).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      message: "网络连接失败，请稍后重试。",
    });
  });

  it("stringifies ApiError as its message only", async () => {
    global.fetch = mockResponse({ detail: "work abc not found" }, { status: 404 });
    const error = await api.work("abc").catch((err: unknown) => err);
    expect(String(error)).toBe("work abc not found");
    expect(String(error)).not.toContain("ApiError");
  });

  it("localizes the network error from the document language", async () => {
    document.documentElement.lang = "en";
    global.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api.dynasties()).rejects.toMatchObject({
      status: 0,
      message: "Network request failed. Please try again.",
    });
    document.documentElement.lang = "zh-Hans";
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
