/** 语言 Context 值与 hook：与提供者组件分离，便于单独测试。 */

import { createContext, useContext } from "react";
import type { Strings } from "./zh";  // Strings 接口定义在 zh.ts 中

export type Locale = "zh" | "en";  // 支持的语言

export interface LocaleContextValue {
  locale: Locale;       // 当前语言
  t: Strings;           // 当前语言的文案集
  setLocale: (locale: Locale) => void;  // 切换语言
}

// 创建 Context，初始值为 null（未挂载提供者时）
export const LocaleContext = createContext<LocaleContextValue | null>(null);

/** useLocale hook：从 Context 读取当前语言状态，必须在 LocaleProvider 内使用 */
export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used under LocaleProvider");  // 运行时保护
  return ctx;
}
