/**
 * 应用骨架：报头（印章品牌 + 四栏目导航 + 设置区）、主区域、页脚。
 *
 * 数据与界面分离：导航项来自 NAV_ITEMS 配置，语言切换来自 LOCALE_OPTIONS，
 * 当前栏目由 activeNavItem(pathname) 统一判定（含详情页归属）。
 *
 * 窄屏（<640px）：品牌与设置一行，四栏目导航独占第二行；
 * 桌面：品牌、导航、设置一行。玻璃效果在 index.css 有 @supports 不透明回退。
 */

import { Link, Outlet, useLocation } from "react-router-dom";
import { useLocale } from "../../i18n/use-locale";
import { useTheme } from "../../theme/use-theme";
import { activeNavItem, NAV_ITEMS } from "../../config/navigation";
import { LOCALE_OPTIONS } from "../../config/locales";

export function Shell() {
  const { t, locale, setLocale } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const active = activeNavItem(location.pathname);

  return (
    <div className="flex min-h-screen flex-col">
      {/* ── 报头 ─────────────────────────────────────────────── */}
      <header className="glass sticky top-0 z-40 border-b-[3px] border-line border-double">
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center gap-x-4 px-4 sm:px-6 lg:px-8 pt-[0.45rem]">
          {/* 品牌：印章方块 + 站名 */}
          <Link
            to="/"
            className="order-1 flex items-center gap-2 min-w-0 text-ink font-zh text-[1.18rem] sm:text-[1.32rem] font-semibold tracking-[0.2em] whitespace-nowrap"
          >
            <span className="grid place-items-center w-[1.7rem] h-[1.7rem] flex-none rounded-xs bg-accent text-on-accent font-kai text-[0.95rem] font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)]">
              碑
            </span>
            {t.brand}
          </Link>

          {/* 四栏目导航：数据驱动；每项最多一个 aria-current */}
          <nav
            className="order-3 -mx-4 flex w-full items-center justify-start gap-[0.5rem] overflow-x-auto border-t border-line-soft px-4 sm:order-2 sm:mx-0 sm:w-auto sm:flex-1 sm:gap-[1.5rem] sm:border-t-0 sm:px-0"
            aria-label={t.navLabel}
          >
            {NAV_ITEMS.map((item) => {
              const isActive = active === item;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isActive ? "page" : undefined}
                  className={`nav-link${isActive ? " active" : ""}`}
                >
                  {t[item.labelKey]}
                </Link>
              );
            })}
          </nav>

          {/* 设置区：界面语言 + 主题；均在 DOM 顺序中位于导航之后 */}
          <div
            className="order-2 ml-auto flex items-center gap-1 sm:order-3"
            role="group"
            aria-label={t.settingsLabel}
          >
            <div
              className="flex border-l border-line pl-[0.75rem]"
              role="group"
              aria-label={t.localeLabel}
            >
              {LOCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={locale === opt.value}
                  title={opt.fullName}
                  onClick={() => setLocale(opt.value)}
                  className={`min-h-[44px] min-w-[44px] px-[0.5rem] border-0 border-b border-transparent font-kai font-medium text-[0.82rem] tracking-[0.08em] cursor-pointer transition-colors ${
                    locale === opt.value
                      ? "border-accent text-accent bg-transparent"
                      : "border-transparent text-ink-3 hover:text-accent"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-label={`${t.themeLabel}${t.labelSeparator}${theme === "dark" ? t.themeDark : t.themeLight}`}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? t.themeLight : t.themeDark}
              onClick={toggleTheme}
              className="grid place-items-center min-h-[44px] min-w-[44px] border-l border-line text-ink-3 hover:text-accent transition-colors cursor-pointer bg-transparent"
            >
              <span aria-hidden className="text-[1.05rem] leading-none">
                {theme === "dark" ? "☀" : "☾"}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* ── 主区域 ──────────────────────────────────────────── */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-8">
        <Outlet />
      </main>

      {/* ── 页脚 ────────────────────────────────────────────── */}
      <footer className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 py-4 border-t-[3px] border-line border-double text-ink-4 font-kai text-[0.78rem] leading-[1.7] tracking-[0.04em] text-center">
        <p className="m-0 max-w-[96ch] mx-auto">{t.colophon}</p>
      </footer>
    </div>
  );
}
