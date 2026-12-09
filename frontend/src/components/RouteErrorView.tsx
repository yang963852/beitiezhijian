/**
 * 路由 chunk 加载失败视图：本地化提示 + 重新载入按钮。
 *
 * 由两处使用：
 * - router.tsx 根路由的 errorElement（React Router 自己的错误边界会先接住
 *   lazy import 失败，外层 class 边界接不到）；
 * - App.tsx 的 RouteErrorBoundary 作为 RouterProvider 之外的兜底。
 */

import { useLocale } from "../i18n/use-locale";

export function RouteErrorView() {
  const { t } = useLocale();
  return (
    <div className="max-w-[920px] mx-auto py-12 text-center">
      <h1 className="font-zh text-2xl text-accent mb-2">{t.routeLoadErrorTitle}</h1>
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
