/**
 * 应用骨架：报头（印章品牌 + 四栏目导航 + 设置区）、主区域、页脚。
 *
 * 数据与界面分离：导航项来自 NAV_ITEMS 配置，语言切换来自 LOCALE_OPTIONS，
 * 当前栏目由 activeNavItem(pathname) 统一判定（含详情页归属）。
 *
 * 窄屏：品牌与设置一行，四栏目导航独占第二行。宽屏主导航单独居中。
 *
 * 报头高度实测后写入 --header-h，供 sticky 定位与地图高度引用，
 * 不再在页面里写死魔法数字。
 */

import { useEffect, useLayoutEffect, useRef } from "react";
import { Link, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { useLocale } from "../../i18n/use-locale";
import { useTheme } from "../../theme/use-theme";
import { activeNavItem, NAV_ITEMS } from "../../config/navigation";
import { LOCALE_OPTIONS } from "../../config/locales";
import githubBlack from "../../assets/github-invertocat-black.svg";
import githubWhite from "../../assets/github-invertocat-white.svg";
import { MoonIcon, SunIcon } from "../icons";

export function Shell() {
  const { t, locale, setLocale } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigationType = useNavigationType();
  const active = activeNavItem(location.pathname);
  const headerRef = useRef<HTMLElement | null>(null);

  // 报头高度随语言与换行变化：实测后写入 CSS 变量，页面只用 var(--header-h)。
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const apply = () => {
      document.documentElement.style.setProperty("--header-h", `${header.offsetHeight}px`);
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // 滚动位置：前进到新页面回到顶部；后退/前进恢复离开时的位置。
  // 用 layout effect，保证先于页面自身的定位 effect（如编年按年份聚焦）。
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const scroller = document.scrollingElement ?? document.documentElement;
    const saved = navigationType === "POP" ? positions.current.get(location.key) : undefined;
    scroller.scrollTop = saved ?? 0;
  }, [location.key, navigationType]);
  useEffect(() => {
    const key = location.key;
    const scroller = document.scrollingElement ?? document.documentElement;
    const remember = () => positions.current.set(key, scroller.scrollTop);
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [location.key]);

  return (
    <div className="flex min-h-screen flex-col">
      {/* ── 报头 ─────────────────────────────────────────────── */}
      <header ref={headerRef} className="site-header sticky top-0 z-40">
        <div className="site-header-layout mx-auto max-w-[1720px]">
          <Link to="/" className="site-brand site-capsule font-zh">
            <span
              aria-hidden="true"
              className="grid size-6 flex-none place-items-center rounded-xs bg-accent font-kai text-[0.9rem] font-semibold text-on-accent"
            >
              碑
            </span>
            <span className="site-brand-label">{t.brand}</span>
          </Link>

          <nav className="site-nav site-capsule" aria-label={t.navLabel}>
            {NAV_ITEMS.map((item) => {
              const isActive = active === item;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isActive ? "page" : undefined}
                  className="nav-link font-zh"
                >
                  {t[item.labelKey]}
                </Link>
              );
            })}
          </nav>

          <div className="site-tools site-capsule" role="group" aria-label={t.settingsLabel}>
            <div className="site-languages" role="group" aria-label={t.localeLabel}>
              {LOCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={locale === opt.value}
                  title={opt.fullName}
                  onClick={() => setLocale(opt.value)}
                  className="site-tool site-language font-kai"
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <a
              href="https://github.com/yang963852/beitiezhijian"
              className="site-tool"
              aria-label={t.githubRepository}
              title={t.githubRepository}
            >
              {/* GitHub Brand Toolkit 的 Invertocat 原稿，按主题选择官方黑白版本。 */}
              <img
                src={theme === "dark" ? githubWhite : githubBlack}
                alt=""
                className="size-[19px] object-contain"
              />
            </a>

            <button
              type="button"
              aria-label={`${t.themeLabel}${t.labelSeparator}${theme === "dark" ? t.themeDark : t.themeLight}`}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? t.themeLight : t.themeDark}
              onClick={toggleTheme}
              className="site-tool"
            >
              {theme === "dark" ? (
                <SunIcon className="text-[1.1rem]" />
              ) : (
                <MoonIcon className="text-[1.1rem]" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ── 主区域：按路径重新进场，内容轻微浮现 ─────────────── */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-8">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      {/* ── 页脚 ────────────────────────────────────────────── */}
      <footer className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 py-4 border-t-[3px] border-line border-double text-ink-4 font-kai text-caption leading-[1.7] tracking-[0.04em] text-center">
        <p className="m-0 max-w-[96ch] mx-auto">{t.colophon}</p>
      </footer>
    </div>
  );
}
