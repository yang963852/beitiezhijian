/**
 * Tailwind CSS 配置 — 碑帖之间设计系统
 *
 * 所有颜色、字体、阴影、圆角均源自原始 beitie-atlas 的 CSS 变量体系，
 * 保持「纸白·墨黑·朱砂」的视觉语言一致性。
 * shadcn/ui 风格的组件通过这些令牌组合实现。
 *
 * 令牌一览：
 * - 颜色：canvas / surface / ink / line / accent（朱砂）/ draft（草稿）/ ok（确认）
 * - 字体：zh（中文衬线）/ kai（楷体）/ reading（阅读衬线）/ mono（等宽）/ sans（无衬线）
 * - 阴影 / 圆角 / 间距 / 过渡均遵循原始设计系统
 */

import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      /* ── 调色板：纸白与墨色 ─────────────────────────────── */
      colors: {
        // 画布与表面层次
        canvas: "#f4eddd",
        "canvas-blue": "#f1e8d6",
        surface: "#fdf9ef",
        "surface-sunken": "#f2e9d8",
        "surface-hover": "#f7edda",
        "surface-active": "#f3e4d5",

        // 墨色层次
        ink: "#2a251e",
        "ink-2": "#554b3d",
        "ink-3": "#756a58",
        "ink-4": "#6f6453",

        // 分隔线
        line: "#d9ccb4",
        "line-soft": "#e8decb",
        "line-accent": "rgba(143, 47, 34, 0.2)",

        // 阅读纸面
        "reading-paper": "#f7f1e4",
        "reading-paper-lift": "#fcf8ee",

        // 朱砂：操作、选中与焦点
        accent: "#8f2f22",
        "accent-strong": "#7a271b",
        "accent-deep": "#6f2119",
        "accent-wash": "#f3e4d5",
        "accent-soft": "#ecd5c0",

        // 草稿色：待考与未核验
        draft: "#8a5a12",
        "draft-wash": "#fbf3e2",
        "draft-line": "#e6d3ab",

        // 确认色：已核验与存世
        ok: "#1c6b45",
        "ok-wash": "#eaf4ee",
        "ok-line": "#cfe4d8",
      },

      /* ── 字体系统 ──────────────────────────────────────────── */
      fontFamily: {
        // 中文衬线：正文与标题
        zh: ['"Source Han Serif SC"', '"Noto Serif SC"', '"Songti SC"', '"STSong"', '"SimSun"', "serif"],
        // 楷体：界面元素与标签
        kai: ['"Kaiti SC"', '"STKaiti"', '"KaiTi"', '"KaiTi_GB2312"', "serif"],
        // 阅读衬线：西文正文
        reading: ['"Palatino Linotype"', '"Book Antiqua"', "Palatino", "Georgia", '"Source Han Serif SC"', '"Noto Serif SC"', "serif"],
        // 等宽：坐标与编号
        mono: ["ui-monospace", "SFMono-Regular", "SF Mono", "Menlo", "Consolas", '"Liberation Mono"', "monospace"],
        // 无衬线：界面辅助
        sans: ['-apple-system', '"BlinkMacSystemFont"', '"Segoe UI"', '"PingFang SC"', '"Microsoft YaHei"', '"Noto Sans SC"', "sans-serif"],
      },

      /* ── 阴影：暖棕色系 ───────────────────────────────────── */
      boxShadow: {
        sm: "0 1px 0 rgba(255,255,255,0.5), 0 1px 2px rgba(60,45,30,0.06)",
        md: "0 1px 0 rgba(255,255,255,0.5), 0 10px 24px -16px rgba(60,45,30,0.35)",
        lg: "0 2px 0 rgba(255,255,255,0.4), 0 26px 50px -24px rgba(45,32,20,0.4)",
      },

      /* ── 圆角 ──────────────────────────────────────────────── */
      borderRadius: {
        xs: "2px",
        sm: "3px",
        md: "4px",
        lg: "6px",
        xl: "8px",
      },

      /* ── 间距与布局 ────────────────────────────────────────── */
      maxWidth: {
        content: "1720px",
        reading: "72ch",
      },

      /* ── 过渡 ──────────────────────────────────────────────── */
      transitionTimingFunction: {
        ease: "cubic-bezier(0.22, 0.61, 0.24, 1)",
      },
    },
  },
  plugins: [],
} satisfies Config;
