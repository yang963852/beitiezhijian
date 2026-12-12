/**
 * Tailwind CSS 配置 — 碑帖之间设计系统
 *
 * 语义色名固定，具体色值由 src/styles/index.css 的 CSS 变量提供：
 * 浅色在 :root，深色在 [data-theme="dark"]。这样页面只使用语义类名，
 * 主题切换只改一组变量，不需要为每个组件写两套样式。
 *
 * Tailwind v4 不会自动读取 JS/TS 配置，styles/index.css 用 @config 显式加载。
 *
 * 令牌一览：
 * - 颜色：canvas / surface / ink / line / accent（点缀）/ draft（待考）/ ok（已核验）
 * - 字体：zh（中文衬线）/ kai（楷体）/ reading（阅读衬线）/ mono（等宽）/ sans（无衬线）
 * - 圆角：xs / sm / md 用于小元素与内嵌表面，lg / xl 用于卡片与大面板
 */

import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      /* ── 语义色：值来自 CSS 变量（浅/深主题） ───────────── */
      colors: {
        // 画布与表面层次
        canvas: "var(--color-canvas)",
        "canvas-blue": "var(--color-canvas-blue)",
        surface: "var(--color-surface)",
        "surface-sunken": "var(--color-surface-sunken)",
        "surface-hover": "var(--color-surface-hover)",
        "surface-active": "var(--color-surface-active)",

        // 墨色层次
        ink: "var(--color-ink)",
        "ink-2": "var(--color-ink-2)",
        "ink-3": "var(--color-ink-3)",
        "ink-4": "var(--color-ink-4)",

        // 分隔线
        line: "var(--color-line)",
        "line-soft": "var(--color-line-soft)",
        "line-accent": "var(--color-line-accent)",

        // 阅读纸面
        "reading-paper": "var(--color-reading-paper)",
        "reading-paper-lift": "var(--color-reading-paper-lift)",

        // 点缀色：操作、选中与焦点
        accent: "var(--color-accent)",
        "accent-strong": "var(--color-accent-strong)",
        "accent-deep": "var(--color-accent-deep)",
        "accent-wash": "var(--color-accent-wash)",
        "accent-soft": "var(--color-accent-soft)",
        "on-accent": "var(--color-on-accent)",

        // 待考与未核验
        draft: "var(--color-draft)",
        "draft-wash": "var(--color-draft-wash)",
        "draft-line": "var(--color-draft-line)",

        // 已核验与存世
        ok: "var(--color-ok)",
        "ok-wash": "var(--color-ok-wash)",
        "ok-line": "var(--color-ok-line)",
      },

      /* ── 字体系统 ──────────────────────────────────────────── */
      fontFamily: {
        // 中文衬线：正文与标题。首项为自托管思源宋体（main.tsx 引入），
        // 其后是各平台常见安装，最后才是系统衬线兜底。
        zh: [
          '"Noto Serif SC"',
          '"Source Han Serif SC"',
          '"Source Han Serif CN"',
          '"Noto Serif CJK SC"',
          '"Songti SC"',
          '"STSong"',
          '"SimSun"',
          "serif",
        ],
        // 楷体：引子、提示与标签。首项为自托管霞鹜文楷。
        kai: [
          '"LXGW WenKai"',
          '"Kaiti SC"',
          '"STKaiti"',
          '"KaiTi"',
          '"KaiTi_GB2312"',
          '"Noto Serif SC"',
          "serif",
        ],
        // 阅读衬线：西文正文 + 中文衬线兜底
        reading: [
          '"Palatino Linotype"',
          '"Book Antiqua"',
          "Palatino",
          "Georgia",
          '"Noto Serif"',
          '"Noto Serif SC"',
          '"Source Han Serif SC"',
          '"Noto Serif CJK SC"',
          "serif",
        ],
        // 等宽：坐标与编号
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "SF Mono",
          "Menlo",
          "Consolas",
          '"Liberation Mono"',
          '"DejaVu Sans Mono"',
          '"Noto Sans Mono"',
          "monospace",
        ],
        // 无衬线：界面辅助
        sans: [
          "-apple-system",
          '"BlinkMacSystemFont"',
          '"Segoe UI"',
          '"PingFang SC"',
          '"Microsoft YaHei"',
          '"Noto Sans SC"',
          '"Noto Sans CJK SC"',
          '"WenQuanYi Micro Hei"',
          "sans-serif",
        ],
      },

      /* ── 阴影：冷绿墨系微阴影，浅深共用 ───────────────────── */
      boxShadow: {
        sm: "0 1px 2px rgba(30,40,32,0.08)",
        md: "0 10px 24px -16px rgba(30,40,32,0.18)",
        lg: "0 clamp(28px, 3vw, 38px) 50px -24px rgba(30,40,32,0.22)",
      },

      /* ── 圆角：与原生 CSS 共用令牌 ─────────────────────────── */
      borderRadius: {
        xs: "var(--radius-xs)",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
      },

      /* ── 字号令牌：全站只引用这一组，不再散落任意 px/rem ─────
         只定义字号，不带行高：行高仍由元素自身的 leading-* 决定，
         避免令牌与局部行高互相覆盖。 */
      fontSize: {
        micro: "11.5px",
        caption: "13px",
        note: "14px",
        label: "14px",
        body: "15px",
        lead: "15px",
        title: "17px",
        // 列表页标题与详情页标题
        heading: "clamp(28px, 3vw, 38px)",
        display: "clamp(25px, 2.1vw, 31px)",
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
