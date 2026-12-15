/**
 * React 之外使用的界面消息（如 API 客户端合成的错误文案）。
 *
 * 组件文案仍以 zh.ts / en.ts 为唯一来源；这里只放无法通过 useLocale()
 * 获取语言的少量技术性提示。语言以 <html lang> 为准，由 LocaleProvider 同步。
 */

import type { Locale } from "./use-locale";

const UI_MESSAGES = {
  zh: {
    validationError: "请求参数校验失败",
    invalidResponse: "服务器返回的数据格式有误，请稍后重试。",
    networkError: "网络连接失败，请稍后重试。",
  },
  en: {
    validationError: "Invalid request parameters",
    invalidResponse: "Unexpected response from the server. Please try again.",
    networkError: "Network request failed. Please try again.",
  },
} satisfies Record<Locale, Record<string, string>>;

export type UiMessageKey = keyof (typeof UI_MESSAGES)["zh"];

/** 按当前文档语言取一条非组件文案；未知语言回退中文。 */
export function uiMessage(key: UiMessageKey): string {
  try {
    if (typeof document !== "undefined" && document.documentElement.lang.startsWith("en")) {
      return UI_MESSAGES.en[key];
    }
  } catch {
    // 文档不可访问时按默认语言处理。
  }
  return UI_MESSAGES.zh[key];
}
