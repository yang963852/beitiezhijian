/** 语言提供者：默认中文，选择持久化到 localStorage。 */

import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { enStrings } from "./en"; // 英文文案
import { LocaleContext, type Locale } from "./use-locale"; // Context 与 hook
import { zhStrings } from "./zh"; // 中文文案（默认语言）

const STORAGE_KEY = "beitie.locale"; // localStorage 键名

/**
 * 从 localStorage 读取已保存的语言偏好。
 * 存储被禁用（隐私模式、策略限制）或值非法时回退中文，不阻塞应用挂载。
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

/** 语言 Context 提供者：注入 locale、t（文案）、setLocale（切换语言） */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(storedLocale); // 初始值从 localStorage 读取

  // 语言与文档语言保持同步：读屏、断词和字体回退依赖 <html lang>。
  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale === "zh" ? "zh-Hans" : "en";
    }
  }, [locale]);

  // useMemo 缓存 value 对象，避免每次渲染都创建新对象导致 Context 消费者重渲染
  const value = useMemo(
    () => ({
      locale,
      t: locale === "zh" ? zhStrings : enStrings, // 根据当前语言选择文案集
      setLocale: (next: Locale) => {
        setLocaleState(next); // 更新 React state
        persistLocale(next); // 持久化到浏览器；失败不影响当前会话
      },
    }),
    [locale]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
