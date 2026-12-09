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
import { useLocale } from "./i18n/use-locale";
import { ThemeProvider } from "./theme";
import { routes } from "./router";
import { Loading } from "./components/ui";

/** 路由 chunk 加载失败时的视图：提示 + 重试按钮。 */
function RouteErrorView() {
  const { t } = useLocale();
  return (
    <div className="max-w-[920px] mx-auto py-12 text-center">
      <h1 className="font-zh text-2xl text-accent mb-2">{t.notFoundTitle}</h1>
      <p className="font-kai text-ink-2 mb-4">{t.routeLoadError}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="font-kai text-accent hover:underline"
      >
        {t.retry}
      </button>
    </div>
  );
}

/** 路由 chunk 加载失败时的兜底边界：捕获后渲染 RouteErrorView，而非白屏。 */
class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[beitie] route chunk failed", error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return <RouteErrorView />;
  }
}

/** 各路由 chunk 的加载占位：报头骨架 + 加载提示。 */
function RouteFallback() {
  const { t } = useLocale();
  return (
    <div className="py-12 text-center">
      <Loading />
      <p className="mt-1 font-kai text-xs text-ink-4">{t.loading}</p>
    </div>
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
      <LocaleProvider>
        <ThemeProvider>
          <RouteErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
              <RouterProvider router={router} />
            </Suspense>
          </RouteErrorBoundary>
        </ThemeProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}
