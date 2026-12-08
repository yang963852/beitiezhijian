/**
 * 碑帖之间 — 访碑. 路由入口。
 *
 * 路由结构：
 *   /            地图首页（三栏工作台）
 *   /works       碑帖作品检索
 *   /work/:id    作品详情
 *   /object/:id  实物详情
 *   /place/:id   地点详情
 *   /catalogue   编年（按朝代浏览全部作品）
 *   /library     笔记（书家索引）
 *   /person/:id 书家详情
 *
 * 数据流：页面 → TanStack Query hooks → api/client → FastAPI。
 * 各页面经 React.lazy 懒加载，入口 chunk 只含路由骨架；
 * 加载失败由 ErrorRouteBoundary 显示重试而非白屏。
 */

import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { LocaleProvider } from "./i18n";
import { useLocale } from "./i18n/use-locale";
import { Shell } from "./components/layout/Shell";
import { Loading } from "./components/ui";

const MapPage = lazy(() => import("./pages/MapPage").then((m) => ({ default: m.MapPage })));
const WorksPage = lazy(() => import("./pages/WorksPage").then((m) => ({ default: m.WorksPage })));
const WorkDetailPage = lazy(() =>
  import("./pages/WorkDetailPage").then((m) => ({ default: m.WorkDetailPage }))
);
const ObjectDetailPage = lazy(() =>
  import("./pages/ObjectDetailPage").then((m) => ({ default: m.ObjectDetailPage }))
);
const PlaceDetailPage = lazy(() =>
  import("./pages/PlaceDetailPage").then((m) => ({ default: m.PlaceDetailPage }))
);
const CataloguePage = lazy(() =>
  import("./pages/CataloguePage").then((m) => ({ default: m.CataloguePage }))
);
const LibraryPage = lazy(() =>
  import("./pages/LibraryPage").then((m) => ({ default: m.LibraryPage }))
);
const PersonDetailPage = lazy(() =>
  import("./pages/PersonDetailPage").then((m) => ({ default: m.PersonDetailPage }))
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);

/** 路由 chunk 加载失败时的视图：提示 + 重试按钮。 */
function RouteErrorView() {
  const { t, locale } = useLocale();
  return (
    <div className="max-w-[920px] mx-auto py-12 text-center">
      <h1 className="font-zh text-2xl text-accent mb-2">{t.notFoundTitle}</h1>
      <p className="font-kai text-ink-2 mb-4">
        {locale === "zh"
          ? "页面资源未能载入，重新载入后再试。"
          : "A page resource failed to load. Reload to try again."}
      </p>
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
    },
  },
});

const router = createBrowserRouter([
  {
    path: "/",
    element: <Shell />,
    children: [
      { index: true, element: <MapPage /> },
      { path: "works", element: <WorksPage /> },
      { path: "work/:workId", element: <WorkDetailPage /> },
      { path: "object/:objectId", element: <ObjectDetailPage /> },
      { path: "place/:placeId", element: <PlaceDetailPage /> },
      { path: "catalogue", element: <CataloguePage /> },
      { path: "library", element: <LibraryPage /> },
      { path: "person/:personId", element: <PersonDetailPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <RouteErrorBoundary>
          <Suspense fallback={<RouteFallback />}>
            <RouterProvider router={router} />
          </Suspense>
        </RouteErrorBoundary>
      </LocaleProvider>
    </QueryClientProvider>
  );
}
