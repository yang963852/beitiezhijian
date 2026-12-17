/**
 * 应用根布局：按 URL 前缀提供语言上下文，并渲染共享骨架 Shell。
 *
 * 中文路径不带前缀，英文路径带 /en；切换语言时跳到对应前缀，
 * 保留当前路径、查询串与锚点。路由错误视图同样按路径决定语言。
 */

import { useLocation, useNavigate } from "react-router-dom";
import { LocaleProvider } from "../i18n";
import type { Locale } from "../i18n/use-locale";
import { localeFromPath, switchLocaleUrl } from "../lib/paths";
import { RouteErrorView } from "./RouteErrorView";
import { Shell } from "./layout/Shell";

export function RootLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const locale = localeFromPath(location.pathname);

  function handleLocaleChange(next: Locale) {
    if (next === locale) return;
    navigate(switchLocaleUrl(location.pathname, location.search, location.hash, next), {
      replace: true,
    });
  }

  return (
    <LocaleProvider locale={locale} onLocaleChange={handleLocaleChange}>
      <Shell />
    </LocaleProvider>
  );
}

/** 路由错误边界位于页面之外：按出错页面的路径提供语言上下文。 */
export function RouteErrorShell() {
  const location = useLocation();
  return (
    <LocaleProvider locale={localeFromPath(location.pathname)}>
      <RouteErrorView />
    </LocaleProvider>
  );
}
