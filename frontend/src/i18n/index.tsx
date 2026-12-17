/** 语言提供者：应用内由 URL 前缀决定语言；独立渲染时可回退本地偏好。 */

import { useCallback, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { enStrings } from "./en"; // 英文文案
import { LocaleContext, type Locale } from "./use-locale"; // Context 与 hook
import { zhStrings } from "./zh"; // 中文文案（默认语言）

const STORAGE_KEY = "beitie.locale"; // localStorage 键名

/**
 * 从 localStorage 读取已保存的语言偏好。
 * 仅在未受控使用（测试、独立组件）时作为初始值；应用内语言以 URL 为准。
 */
function storedLocale(): Locale {
  try {
    if (typeof localStorage === "undefined") return "zh";
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "en" ? "en" : "zh";
  } catch {
    return "zh";
  }
}

/** 写入语言偏好；写入失败只影响下次访问，当前会话仍可切换。 */
function persistLocale(locale: Locale): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, locale);
    }
  } catch {
    // 存储受限时不提示内部错误；用户仍可在本次会话内切换语言。
  }
}

/**
 * 语言 Context 提供者。
 *
 * - 传入 locale 时受控：语言完全由调用方（应用路由的 URL 前缀）决定，
 *   切换只调用 onLocaleChange，由路由导航到对应前缀。
 * - 不传 locale 时保持原有行为：读写本地偏好，便于单测与独立组件渲染。
 */
export function LocaleProvider({
  children,
  locale: controlledLocale,
  onLocaleChange,
}: {
  children: ReactNode;
  locale?: Locale;
  onLocaleChange?: (locale: Locale) => void;
}) {
  const [uncontrolledLocale, setUncontrolledLocale] = useState<Locale>(storedLocale);
  const locale = controlledLocale ?? uncontrolledLocale;

  const setLocale = useCallback(
    (next: Locale) => {
      persistLocale(next);
      if (onLocaleChange) onLocaleChange(next);
      else setUncontrolledLocale(next);
    },
    [onLocaleChange]
  );

  // 语言与文档语言保持同步：读屏、断词和字体回退依赖 <html lang>。
  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale === "zh" ? "zh-Hans" : "en";
    }
  }, [locale]);

  const value = useMemo(
    () => ({
      locale,
      t: locale === "zh" ? zhStrings : enStrings,
      setLocale,
    }),
    [locale, setLocale]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
