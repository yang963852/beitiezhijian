/**
 * 主题提供者：浅色 / 深色切换，偏好持久化到 localStorage。
 *
 * 首屏由 index.html 的内联脚本在 CSS 绘制前写入 <html data-theme>，
 * 避免刷新时先亮后暗。本模块读取该属性作为初始值，并负责后续切换；
 * 两边规则保持一致：合法存储值 → 系统配色 → 浅色。
 */

import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { ThemeContext, type Theme } from "./use-theme";

const STORAGE_KEY = "beitie.theme";

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

/** 系统配色偏好；不支持 matchMedia 时按浅色处理。 */
function systemTheme(): Theme {
  try {
    if (typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
  } catch {
    // 环境不支持时使用浅色。
  }
  return "light";
}

/** 读取已保存的显式选择；无值、非法值或存储受限时返回 null。 */
function storedTheme(): Theme | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const value = localStorage.getItem(STORAGE_KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

/** 初始主题：优先采用内联脚本已写入的属性，保证首屏与挂载后一致。 */
function resolveInitialTheme(): Theme {
  try {
    const applied = document.documentElement.dataset.theme;
    if (isTheme(applied)) return applied;
  } catch {
    // 文档不可访问时继续按存储/系统判断。
  }
  return storedTheme() ?? systemTheme();
}

/** 写入主题偏好；失败只影响下次访问，当前会话仍可切换。 */
function persistTheme(theme: Theme): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, theme);
    }
  } catch {
    // 存储受限时不向界面暴露内部错误。
  }
}

/**
 * 应用主题变更。浏览器支持 View Transitions 时用它做整屏交叉淡入，
 * 避免浅深切换时颜色硬切；不支持或用户要求减少动效时直接切换。
 */
function applyTheme(commit: () => void): void {
  const startViewTransition = (
    document as Document & {
      startViewTransition?: (callback: () => void) => { finished: Promise<void> };
    }
  ).startViewTransition;
  const reduceMotion =
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (typeof startViewTransition === "function" && !reduceMotion) {
    try {
      void startViewTransition.call(document, commit).finished.catch(() => {
        // 过渡被中断时状态已提交，忽略即可。
      });
      return;
    } catch {
      // 个别实现会在不支持的环境抛错，退回直接切换。
    }
  }
  commit();
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(resolveInitialTheme);

  useLayoutEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = theme;
    }
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      setTheme: (next: Theme) => {
        applyTheme(() => {
          setThemeState(next);
          persistTheme(next);
        });
      },
      toggleTheme: () => {
        const next: Theme = theme === "light" ? "dark" : "light";
        applyTheme(() => {
          setThemeState(next);
          persistTheme(next);
        });
      },
    }),
    [theme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
