/**
 * 碑帖之间 — 应用入口。
 *
 * 路由表在 src/router.tsx（可被测试以 createMemoryRouter 复用）。
 * 数据流：页面 → TanStack Query hooks → api/client → FastAPI。
 * 各页面经 React.lazy 懒加载，入口 chunk 只含路由骨架；
 * 加载失败由 RouteErrorBoundary 显示重试而非白屏。
 */

import { Component, Suspense, type ErrorInfo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { ApiError } from "./api/client";
import { LocaleProvider } from "./i18n";
import { localeFromPath } from "./lib/paths";
import { ThemeProvider } from "./theme";
import { routes } from "./router";
import { RouteErrorView } from "./components/RouteErrorView";
import { Loading } from "./components/ui";

/**
 * 路由外层（Suspense 兜底与错误边界）拿不到 Router 的 location，
 * 直接按地址栏路径判断语言；否则会退回本地偏好，导致中文页显示英文提示。
 */
function currentPathLocale() {
  if (typeof window === "undefined") return "zh" as const;
  return localeFromPath(window.location.pathname);
}

/** 路由 chunk 加载失败时的兜底边界：捕获后渲染 RouteErrorView，而非白屏。 */
export class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[beitie] route chunk failed", error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    // 兜底边界位于路由之外，没有 URL 语言上下文，按地址路径判断当前语言。
    return (
      <LocaleProvider locale={currentPathLocale()}>
        <RouteErrorView />
      </LocaleProvider>
    );
  }
}

/** 各路由 chunk 的加载占位：居中的加载提示。 */
export function RouteFallback() {
  // Loading 读取 i18n 文案；Suspense 兜底位于 RouterProvider 之外，
  // 必须自带 LocaleProvider，否则 useLocale 会抛错并触发外层错误边界。
  return (
    <LocaleProvider locale={currentPathLocale()}>
      <div className="py-12 text-center">
        <Loading />
      </div>
    </LocaleProvider>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // 4xx 是确定性失败（如记录不存在），重试只会拖慢错误呈现；
      // 网络/5xx 保留一次自动重试，之后由用户手动重试。
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          return false;
        }
        return failureCount < 1;
      },
    },
  },
});

const router = createBrowserRouter(routes);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RouteErrorBoundary>
          <Suspense fallback={<RouteFallback />}>
            <RouterProvider router={router} />
          </Suspense>
        </RouteErrorBoundary>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
