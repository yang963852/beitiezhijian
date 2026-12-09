/**
 * 应用骨架：报头（印章品牌 + 导航 + 中英切换）、主区域、页脚。
 *
 * 数据与界面分离：导航项来自 NAV_ITEMS 配置，语言切换来自 LOCALE_OPTIONS 配置，
 * Shell 只做渲染——调整入口或语言只需改配置文件，无需改动组件逻辑。
 *
 * 报头布局：品牌（左）· 三栏导航（中）· 语言切换（右），sticky 顶部。
 */

import { NavLink, Outlet } from "react-router-dom";
import { useLocale } from "../../i18n/use-locale";
import { useTheme } from "../../theme/use-theme";
import { NAV_ITEMS } from "../../config/navigation";
import { LOCALE_OPTIONS } from "../../config/locales";

export function Shell() {
  const { t, locale, setLocale } = useLocale();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-screen flex-col">
      {/* ── 报头 ─────────────────────────────────────────────── */}
      <header className="glass sticky top-0 z-40 flex items-center justify-between gap-4 border-b-[3px] border-line border-double pt-[0.45rem] px-[1rem] sm:px-[2rem] lg:px-[3rem]">
        {/* 品牌：印章方块 + 站名 + 副标题 */}
        <NavLink
          to="/"
          className="flex items-center gap-2 min-w-0 text-ink font-zh text-[1.32rem] font-semibold tracking-[0.2em] whitespace-nowrap"
        >
          <span className="grid place-items-center w-[1.7rem] h-[1.7rem] flex-none rounded-xs bg-accent text-on-accent font-kai text-[0.95rem] font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)]">
            碑
          </span>
          {t.brand}
        </NavLink>

        {/* 五栏导航：数据驱动，从 NAV_ITEMS 渲染 */}
        <nav
          className="flex items-center gap-[1.5rem] border-b border-line-soft px-[1rem] sm:px-[2rem] overflow-x-auto"
          aria-label={t.navLabel}
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
            >
              {t[item.labelKey]}
            </NavLink>
          ))}
        </nav>

        {/* 语言切换：数据驱动，从 LOCALE_OPTIONS 渲染 */}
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
              className={`min-h-[44px] px-[0.5rem] border-0 border-b border-transparent font-kai font-medium text-[0.82rem] tracking-[0.08em] cursor-pointer transition-colors ${
                locale === opt.value
                  ? "border-accent text-accent bg-transparent"
                  : "border-transparent text-ink-3 hover:text-accent"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* 主题切换：与语言切换并列，偏好存入 localStorage */}
        <button
          type="button"
          aria-label={`${t.themeLabel}：${theme === "dark" ? t.themeDark : t.themeLight}`}
          aria-pressed={theme === "dark"}
          title={theme === "dark" ? t.themeLight : t.themeDark}
          onClick={toggleTheme}
          className="grid place-items-center min-h-[44px] min-w-[44px] border-l border-line text-ink-3 hover:text-accent transition-colors cursor-pointer bg-transparent"
        >
          <span aria-hidden className="text-[1.05rem] leading-none">
            {theme === "dark" ? "☀" : "☾"}
          </span>
        </button>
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
