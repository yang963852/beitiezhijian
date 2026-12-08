/**
 * shadcn/ui 风格的基础组件集合。
 * 所有样式通过 Tailwind 工具类 + 自定义令牌实现，保持原始设计系统的一致性。
 * 每个组件都标注了在原始 beitie-atlas 中对应的 CSS 类名，便于审查对照。
 *
 * 组件一览：Button / LinkButton / Tag / Badge / Mono / Muted / Pane /
 * Section / Fact / Loading / Empty / ErrorNotice / BackLink
 */

import type { ReactNode } from "react";

/* ── 按钮 ─────────────────────────────────────────────────────────────── */

/** .button / .button--primary — 主按钮、朱砂填充 */
export function Button({
  children,
  variant = "default",
  className = "",
  ...props
}: {
  children: ReactNode;
  variant?: "default" | "primary" | "quiet" | "ghost";
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const base =
    "inline-flex items-center justify-center gap-1.5 min-h-[34px] px-[15px] " +
    "rounded-sm border font-medium text-[13.5px] cursor-pointer " +
    "transition-all duration-150 ease-[cubic-bezier(0.22,0.61,0.24,1)] " +
    "active:translate-y-[0.5px] disabled:opacity-50 disabled:pointer-events-none";
  const variants = {
    default: "border-line bg-surface text-ink hover:bg-surface-hover",
    primary: "border-accent bg-accent text-[#faf3e3] hover:bg-accent-strong",
    quiet: "border-transparent bg-transparent text-accent hover:bg-accent-wash",
    ghost: "px-2 border-transparent bg-transparent text-accent hover:bg-accent-wash",
  };
  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}

/** .link-button — 文字链接样式按钮 */
export function LinkButton({
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`block m-0 p-0 border-0 bg-none text-accent font-inherit text-[13.5px] text-left cursor-pointer hover:underline hover:underline-offset-2 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

/* ── 标签 / 徽章 ──────────────────────────────────────────────────────── */

/** .tag — 元数据小标签（精度、存世状态等） */
export function Tag({
  children,
  variant = "default",
  className = "",
}: {
  children: ReactNode;
  variant?: "default" | "ok" | "warn";
  className?: string;
}) {
  const variants = {
    default: "border-line-soft bg-surface-hover text-ink-3",
    ok: "border-ok-line bg-ok-wash text-ok",
    warn: "border-draft-line bg-draft-wash text-draft",
  };
  return (
    <span
      className={`inline-block px-[7px] py-px border rounded-md text-[11.5px] whitespace-nowrap ${variants[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

/** .badge — 详情页眉部类型徽章 */
export function Badge({
  children,
  variant = "default",
  className = "",
}: {
  children: ReactNode;
  variant?: "default" | "draft";
  className?: string;
}) {
  const variants = {
    default: "border-line bg-surface-sunken text-ink-2",
    draft: "border-draft-line bg-draft-wash text-draft",
  };
  return (
    <span
      className={`inline-block px-[9px] py-[2px] border rounded-full text-[11.5px] font-medium leading-[1.5] ${variants[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ── 文本辅助 ─────────────────────────────────────────────────────────── */

/** .mono — 等宽字体（坐标、编号） */
export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`font-mono text-[0.92em] tabular-nums tracking-tight ${className}`}
    >
      {children}
    </span>
  );
}

/** .muted — 次要文字 */
export function Muted({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`m-0 text-ink-3 text-sm ${className}`}>{children}</p>;
}

/* ── 卡片面板 ─────────────────────────────────────────────────────────── */

/** .pane — 工作台三栏中的每一栏 */
export function Pane({
  children,
  title,
  sub,
  className = "",
  ...props
}: {
  children: ReactNode;
  title?: string;
  sub?: string;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`min-w-0 bg-surface border border-black/5 rounded-lg shadow-sm ${className}`}
      {...props}
    >
      {title && (
        <div className="px-[18px] pt-[18px] pb-[12px]">
          <h2 className="m-0 text-base font-semibold tracking-[0.02em] text-ink">
            {title}
          </h2>
          {sub && <p className="mt-0.5 max-w-[72ch] text-ink-4 text-[12.5px] leading-[1.5]">{sub}</p>}
        </div>
      )}
      {children}
    </div>
  );
}

/* ── 详情页区块 ────────────────────────────────────────────────────────── */

/** .section — 详情页中的每个知识段落（背景、撰书者、流传等） */
export function Section({
  title,
  children,
  meta,
  className = "",
  ...props
}: {
  title?: string;
  children: ReactNode;
  meta?: string;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={`mt-[26px] pt-[18px] border-t border-line-soft ${className}`}
      {...props}
    >
      {title && (
        <h3 className="m-0 text-xs font-semibold tracking-[0.08em] uppercase text-ink">
          {title}
        </h3>
      )}
      {meta && (
        <p className="mt-[5px] text-ink-4 text-xs leading-[1.5]">{meta}</p>
      )}
      {children}
    </section>
  );
}

/** .fact — 详情页事实行（书体 / 尺寸 / 朝代 …） */
export function Fact({
  term,
  children,
}: {
  term: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(5em,30%)_minmax(0,1fr)] gap-1em py-[0.55em] border-b border-line-soft min-w-0 last:border-b-0">
      <dt className="m-0 text-ink-4 text-[11.5px] tracking-[0.02em]">{term}</dt>
      <dd className="mt-[3px] text-ink text-[14.5px] leading-[1.5]">
        {children}
      </dd>
    </div>
  );
}

/* ── 状态组件 ──────────────────────────────────────────────────────────── */

/** 加载状态 — .loading */
export function Loading() {
  return (
    <p className="font-kai text-sm text-ink-3" role="status">
      加载中…
    </p>
  );
}

/** 空状态 — .empty */
export function Empty({ label }: { label?: string }) {
  return (
    <p className="mt-2 text-ink-4 text-[13px] leading-[1.6] font-kai" role="status">
      {label ?? "暂无内容。"}
    </p>
  );
}

/** 错误提示 — .notice */
export function ErrorNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="rounded-sm bg-accent-wash p-3 border border-accent/20 text-accent text-sm"
      role="alert"
    >
      <p>数据加载失败：{message}</p>
      {onRetry && (
        <p className="mt-1">
          <button className="font-kai text-accent hover:underline">
            重新加载
          </button>
        </p>
      )}
    </div>
  );
}

/** 返回链接 */
export function BackLink({ to, label }: { to: string; label?: string }) {
  return (
    <p className="mt-[36px]">
      <a href={to} className="font-sans text-[13px] text-accent">
        {label ?? "返回地图"}
      </a>
    </p>
  );
}
