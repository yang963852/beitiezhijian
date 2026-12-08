/** 语言提供者：默认中文，选择持久化到 localStorage。 */

import { useMemo, useState, type ReactNode } from "react";
import { enStrings } from "./en";       // 英文文案
import { LocaleContext, type Locale } from "./use-locale";  // Context 与 hook
import { zhStrings } from "./zh";      // 中文文案（默认语言）

const STORAGE_KEY = "beitie.locale";  // localStorage 键名

/** 从 localStorage 读取已保存的语言偏好，无记录时默认中文 */
function storedLocale(): Locale {
  if (typeof localStorage === "undefined") return "zh";
  const value = localStorage.getItem(STORAGE_KEY);
  return value === "en" ? "en" : "zh";
}

/** 语言 Context 提供者：注入 locale、t（文案）、setLocale（切换语言） */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(storedLocale);  // 初始值从 localStorage 读取

  // useMemo 缓存 value 对象，避免每次渲染都创建新对象导致 Context 消费者重渲染
  const value = useMemo(
    () => ({
      locale,
      t: locale === "zh" ? zhStrings : enStrings,  // 根据当前语言选择文案集
      setLocale: (next: Locale) => {
        setLocaleState(next);                    // 更新 React state
        localStorage.setItem(STORAGE_KEY, next);  // 持久化到浏览器
      },
    }),
    [locale]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
