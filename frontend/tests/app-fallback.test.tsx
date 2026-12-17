/**
 * 路由外层兜底：Suspense 加载占位与错误边界都在 RouterProvider 之外，
 * 需要按地址栏路径自带语言上下文，不能依赖本地偏好或缺失 Provider。
 */

import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, RouteErrorBoundary, RouteFallback } from "../src/App";

function setPath(path: string) {
  window.history.replaceState({}, "", path);
}

function Throwing(): ReactElement {
  throw new Error("boom");
}

afterEach(() => {
  localStorage.clear();
  setPath("/");
  vi.restoreAllMocks();
});

describe("路由外层兜底", () => {
  it("加载占位在无外层 Provider 时可渲染，并按路径显示中文", () => {
    setPath("/");
    render(<RouteFallback />);
    expect(screen.getByRole("status")).toHaveTextContent("加载中…");
  });

  it("加载占位在 /en 下显示英文", () => {
    setPath("/en");
    render(<RouteFallback />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
  });

  it("错误兜底按地址路径判断语言，不受本地偏好影响", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.setItem("beitie.locale", "en");
    setPath("/works");
    render(
      <RouteErrorBoundary>
        <Throwing />
      </RouteErrorBoundary>
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("页面资源未能载入");
  });

  it("错误兜底在 /en 下显示英文", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.setItem("beitie.locale", "zh");
    setPath("/en/works");
    render(
      <RouteErrorBoundary>
        <Throwing />
      </RouteErrorBoundary>
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Page resource failed to load"
    );
  });

  it("完整应用懒加载时显示骨架与加载占位，不落入错误页", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        )
      )
    );
    setPath("/");
    render(<App />);
    expect(await screen.findByRole("link", { name: /碑帖之间/ })).toBeInTheDocument();
    expect(screen.queryByText("页面资源未能载入")).not.toBeInTheDocument();
  });
});
