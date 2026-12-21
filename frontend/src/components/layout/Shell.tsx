/**
 * 应用骨架：报头（印章品牌 + 四栏目导航 + 设置区）、主区域、页脚。
 *
 * 数据与界面分离：导航项来自 NAV_ITEMS 配置，语言切换来自 LOCALE_OPTIONS，
 * 当前栏目由 activeNavItem(pathname) 统一判定（含详情页归属）。
 *
 * 窄屏：品牌与设置一行，四栏目导航独占第二行。宽屏主导航单独居中。
 *
 * 报头、主区与页脚共用 --frame-gutter 与 --frame-max，左右竖线保持对齐。
 *
 * 页脚居中显示品牌、当前栏目与两项备案信息。中英文页面均保留备案号原文。
 *
 * 报头高度实测后写入 --header-h，供 sticky 定位与地图高度引用，
 * 不再在页面里写死魔法数字。
 */

import { useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router-dom";
import { useLocale } from "../../i18n/use-locale";
import { useTheme } from "../../theme/use-theme";
import { activeNavItem, NAV_ITEMS } from "../../config/navigation";
import { LOCALE_OPTIONS } from "../../config/locales";
import { stripLocalePrefix } from "../../lib/paths";
import { LocalLink } from "../LocalLink";
import githubBlack from "../../assets/github-invertocat-black.svg";
import githubWhite from "../../assets/github-invertocat-white.svg";
import mpsFilingIcon from "../../assets/mps-filing.png";
import { MoonIcon, NavIcon, SunIcon } from "../icons";

export function Shell() {
  const { t, locale, setLocale } = useLocale();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigationType = useNavigationType();
  // 栏目归属只看中文基准路径：/en/works 与 /works 同属「访碑」。
  const active = activeNavItem(stripLocalePrefix(location.pathname));
  const sectionTitle = active ? `${t.brand} · ${t[active.labelKey]}` : t.brand;
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    document.title = sectionTitle;
  }, [sectionTitle]);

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
      <header ref={headerRef} className="site-header frame sticky top-0 z-40">
        <div className="site-header-layout">
          <LocalLink to="/" className="site-brand font-zh">
            <img src="/favicon.svg" alt="" className="site-seal" width="42" height="42" />
            <span>{t.brand}</span>
          </LocalLink>

          <nav className="site-nav glass" aria-label={t.navLabel}>
            {NAV_ITEMS.map((item) => {
              const isActive = active === item;
              return (
                <LocalLink
                  key={item.to}
                  to={item.to}
                  aria-current={isActive ? "page" : undefined}
                  className="nav-link font-zh"
                >
                  <NavIcon name={item.icon} />
                  {t[item.labelKey]}
                </LocalLink>
              );
            })}
          </nav>

          <div className="site-tools glass" role="group" aria-label={t.settingsLabel}>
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
      <main className="frame flex-1 pt-[var(--stack-3)] pb-[var(--stack-4)]">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      {/* ── 页脚 ─────────────────────────────────────────────── */}
      <footer className="frame py-4 border-t border-line text-center text-ink-4 font-kai text-caption leading-[1.7] tracking-[0.04em]">
        <p className="m-0">{sectionTitle}</p>
        <div className="flex flex-wrap items-center justify-center gap-x-4 text-ink-3">
          <a
            lang="zh-Hans"
            href="https://beian.miit.gov.cn/"
            className="py-1 underline underline-offset-2 hover:text-accent"
          >
            京ICP备2026089753号-1
          </a>
          <a
            lang="zh-Hans"
            href="https://beian.mps.gov.cn/#/query/webSearch?code=11010802051799"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 py-1 underline underline-offset-2 hover:text-accent"
          >
            <img src={mpsFilingIcon} alt="" width="19" height="20" />
            京公网安备11010802051799号
          </a>
        </div>
      </footer>
    </div>
  );
}
