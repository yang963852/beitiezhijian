/**
 * shadcn/ui 风格的基础组件集合。
 * 所有样式通过 Tailwind 工具类 + 自定义令牌实现，保持原始设计系统的一致性。
 * 每个组件都标注了在原始 beitie-atlas 中对应的 CSS 类名，便于审查对照。
 *
 * 组件一览：Button / LinkButton / CollectionHeading / Select / TextInput / SearchInput / Tag / Badge / Mono / Muted /
 * Pane / Section / Fact / Loading / ListSkeleton / ArticleSkeleton / Empty /
 * ErrorNotice / BackLink
 */

import type { ReactNode } from "react";
import { LocalLink } from "./LocalLink";
import { useLocale } from "../i18n/use-locale";
import { ChevronDownIcon } from "./icons";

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
    "inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[34px] px-[15px] " +
    "rounded-full border font-medium text-label cursor-pointer " +
    "transition-all duration-150 ease-[cubic-bezier(0.22,0.61,0.24,1)] " +
    "active:translate-y-[0.5px] disabled:opacity-50 disabled:pointer-events-none";
  const variants = {
    default: "border-line bg-surface text-ink hover:bg-surface-hover",
    primary: "border-accent bg-accent text-on-accent hover:bg-accent-strong",
    quiet:
      "border-transparent bg-transparent text-accent hover:bg-accent-wash hover:text-accent-strong",
    ghost:
      "px-2 border-transparent bg-transparent text-accent hover:bg-accent-wash hover:text-accent-strong",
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
      className={`block m-0 p-0 border-0 bg-none text-accent text-label text-left cursor-pointer hover:underline hover:underline-offset-2 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

/** 图录类页面共用页题，作品数量与题名分开，便于读屏按标题跳转。 */
export function CollectionHeading({
  title,
  hint,
  count,
}: {
  title: string;
  hint: string;
  count?: string;
}) {
  return (
    <header className="collection-heading">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <h1 className="font-zh text-heading font-semibold leading-tight">{title}</h1>
        {count && <span className="font-kai text-body text-ink-3">{count}</span>}
      </div>
      <p className="mt-2 font-kai text-body text-ink-2">{hint}</p>
    </header>
  );
}

/* ── 表单控件 ─────────────────────────────────────────────────────────── */

/**
 * 选择框：去掉浏览器原生外观，统一边框、圆角与焦点光环，
 * 箭头由 ChevronDownIcon 自绘，随主题变色。
 */
export function Select({
  children,
  className = "",
  ...props
}: React.ComponentPropsWithRef<"select">) {
  return (
    <span className="relative inline-flex min-w-0">
      <select
        className={`focus-accent min-h-[44px] lg:min-h-[40px] w-full min-w-0 appearance-none rounded-md border border-line bg-surface pl-2.5 pr-8 font-zh text-body text-ink transition-colors disabled:opacity-50 ${className}`}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[0.95em] text-ink-4" />
    </span>
  );
}

/**
 * 文本输入：与 Select 同一套尺寸与圆角。
 * sunken 用于面板内的搜索框（无边框、沉入底色），default 用于页面级筛选栏。
 */
export function TextInput({
  variant = "default",
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { variant?: "default" | "sunken" }) {
  const surface =
    variant === "sunken" ? "border-transparent bg-surface-sunken" : "border-line bg-surface";
  return (
    <input
      className={`focus-accent min-h-[44px] lg:min-h-[34px] min-w-0 rounded-md border px-3 font-zh text-body text-ink transition-colors ${surface} ${className}`}
      {...props}
    />
  );
}

/** 搜索图标仅为视觉提示，输入名称仍由各页本地化文案提供。 */
export function SearchInput({
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="relative flex min-w-0 flex-1 items-center">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        className="pointer-events-none absolute left-3 size-[18px] text-ink-3"
      >
        <circle cx="10" cy="10" r="7" />
        <path d="m15 15 6 6" />
      </svg>
      <TextInput
        {...props}
        className={`w-full pl-10 lg:min-h-[40px] placeholder:text-ink-4 ${className}`}
      />
    </span>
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
      className={`inline-block px-[7px] py-px border rounded-full text-micro whitespace-nowrap ${variants[variant]} ${className}`}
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
      className={`inline-block px-[9px] py-[2px] border rounded-full text-micro font-medium leading-[1.5] ${variants[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ── 文本辅助 ─────────────────────────────────────────────────────────── */

/** .mono — 等宽字体（坐标、编号） */
export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`font-mono text-[0.92em] tabular-nums tracking-tight ${className}`}>
      {children}
    </span>
  );
}

/** .muted — 次要文字 */
export function Muted({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`m-0 text-ink-3 text-body ${className}`}>{children}</p>;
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
      className={`min-w-0 bg-surface border border-line-soft rounded-lg shadow-sm ${className}`}
      {...props}
    >
      {title && (
        <div className="px-[18px] pt-[18px] pb-[12px]">
          <h2 className="m-0 text-base font-semibold tracking-[0.02em] text-ink">{title}</h2>
          {sub && (
            <p className="mt-0.5 max-w-[72ch] text-ink-4 text-caption leading-[1.5]">{sub}</p>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

/* ── 详情页区块 ────────────────────────────────────────────────────────── */

/**
 * .section — 详情页中的每个知识段落（背景、撰书者、流传等）
 *
 * 标签在左栏、内容在右栏（.lanes），与事实行共用同一组竖线；
 * 窄屏下标签回到内容上方。上方分隔线与节奏由 .rule-above 统一。
 */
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
    <section className={`lanes rule-above ${className}`} {...props}>
      {title && (
        <h2 className="lane-label m-0 text-caption font-semibold tracking-[0.08em] uppercase text-ink">
          {title}
        </h2>
      )}
      {meta && <p className="mt-[5px] text-ink-4 text-caption leading-[1.5]">{meta}</p>}
      {children}
    </section>
  );
}

/** .fact — 详情页事实行（书体 / 尺寸 / 朝代 …） */
export function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="fact-row">
      <dt className="m-0 text-ink-4 text-micro tracking-[0.02em]">{term}</dt>
      <dd className="m-0 text-ink text-body leading-[1.5]">{children}</dd>
    </div>
  );
}

/* ── 状态组件 ──────────────────────────────────────────────────────────── */
// 全站唯一实现。文案来自 i18n 字典，调用方不重复拼写中文。

/** 加载状态 — .loading。label 可覆盖默认「加载中…」。 */
export function Loading({ label }: { label?: string }) {
  const { t } = useLocale();
  return (
    <p className="font-kai text-note text-ink-3" role="status">
      {label ?? t.loading}
    </p>
  );
}

/** 骨架占位块：仅视觉，aria-hidden，由调用方的容器承担状态语义。 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`skeleton block w-full ${className}`} />;
}

/**
 * 列表加载占位：标题 + 元信息两行一组，行数可调。
 * 读屏仍能听到「加载中…」，视觉上不再是一行孤零零的文字。
 */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  const { t } = useLocale();
  return (
    <div role="status" aria-live="polite" className="py-1">
      <span className="sr-only">{t.loading}</span>
      <div aria-hidden className="grid">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="grid gap-1.5 border-b border-line-soft py-[0.7rem]">
            <Skeleton className="h-[1.05rem] w-[56%]" />
            <Skeleton className="h-[0.75rem] w-[30%]" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** 详情页加载占位：徽章、标题、事实行与两段正文。 */
export function ArticleSkeleton() {
  const { t } = useLocale();
  return (
    <div role="status" aria-live="polite" className="page">
      <span className="sr-only">{t.loading}</span>
      <div aria-hidden className="grid gap-3">
        <Skeleton className="h-[1.1rem] w-[4.5rem] rounded-full" />
        <Skeleton className="h-[1.9rem] w-[62%]" />
        <Skeleton className="h-[0.85rem] w-[38%]" />
        <div className="lanes rule-above">
          <Skeleton className="lane-label h-[0.85rem] w-[60%]" />
          <div className="grid gap-2">
            <Skeleton className="h-[0.85rem] w-[70%]" />
            <Skeleton className="h-[0.85rem] w-[54%]" />
            <Skeleton className="h-[0.85rem] w-[64%]" />
          </div>
        </div>
        <div className="lanes">
          <Skeleton className="lane-label h-[0.85rem] w-[45%]" />
          <div className="grid gap-2">
            <Skeleton className="h-[0.85rem] w-full" />
            <Skeleton className="h-[0.85rem] w-[92%]" />
            <Skeleton className="h-[0.85rem] w-[78%]" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 空状态 — .empty。detail 用于回显当前生效的筛选条件。 */
export function Empty({ label, detail }: { label?: string; detail?: string }) {
  const { t } = useLocale();
  return (
    <div role="status">
      <p className="mt-2 text-ink-4 text-note leading-[1.6] font-kai">{label ?? t.empty}</p>
      {detail && <p className="mt-1 text-ink-4 text-caption leading-[1.6] font-kai">{detail}</p>}
    </div>
  );
}

/**
 * 错误提示 — .notice。重试按钮必须绑定 onRetry；无回调时不显示按钮。
 * 文案分两层：前半句是给人看的结论，后半句原始信息降为次要样式，
 * 既保留排错线索，又不把后端原文当成主标题。
 */
export function ErrorNotice({
  message,
  onRetry,
  retryLabel,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const { t } = useLocale();
  return (
    <div className="rounded-md bg-accent-wash p-3 border border-accent/20 text-ink" role="alert">
      <p className="m-0 font-zh text-label leading-[1.6]">
        {t.loadErrorTitle}
        <span className="break-words font-mono text-caption text-ink-3">{message}</span>
      </p>
      {onRetry && (
        <p className="mt-1.5">
          <button
            type="button"
            onClick={onRetry}
            className="font-kai text-label text-accent-strong hover:underline"
          >
            {retryLabel ?? t.retry}
          </button>
        </p>
      )}
    </div>
  );
}

/** 返回链接：站内导航使用路由 Link，避免整页刷新。 */
export function BackLink({ to, label, state }: { to: string; label?: string; state?: unknown }) {
  const { t } = useLocale();
  return (
    <p className="mt-[var(--stack-4)]">
      <LocalLink to={to} state={state} className="font-sans text-note text-accent hover:underline">
        {label ?? t.backHome}
      </LocalLink>
    </p>
  );
}
