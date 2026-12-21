/**
 * 界面图标：统一使用内联 SVG。
 *
 * 不用 Unicode 字符（☀ / ☾ / × / ▸）做图标：它们的字形取决于访客系统字体，
 * 在 Windows、macOS 与移动端差异明显，甚至可能显示为方块或彩色 emoji。
 * 这里全部以 currentColor 描边，尺寸跟随 font-size，主题切换自动跟随。
 */

type IconProps = {
  className?: string;
};

const base = "inline-block h-[1em] w-[1em] shrink-0";

/** 导航文字始终保留，图标只作识别提示，窄屏英文优先给栏目名留空间。 */
const navPaths = {
  map: "m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16",
  time: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0Z M12 6v6l4 2.25",
  brush:
    "M9.5 13.5C12 9 18.5 2 21 3c1 2.5-6 9-10.5 11.5 M9.5 13.5C7 11.8 5 13.4 4.7 16.4 4.5 18 3.8 19 2.5 20c6.5 1.2 10.6-2.6 7-6.5Z",
  book: "M12 6Q8 3 2 4.5V19q6-1.5 10 1 4-2.5 10-1V4.5Q16 3 12 6v14",
};

export function NavIcon({ name }: { name: keyof typeof navPaths }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={navPaths[name]} />
    </svg>
  );
}

/** 太阳：切回浅色主题。 */
export function SunIcon({ className = "" }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      className={`${base} ${className}`}
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6" />
    </svg>
  );
}

/** 月亮：切到深色主题。 */
export function MoonIcon({ className = "" }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${base} ${className}`}
    >
      <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z" />
    </svg>
  );
}

/** 关闭：预览面板与筛选标签的清除按钮。 */
export function CloseIcon({ className = "" }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      className={`${base} ${className}`}
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** 下拉箭头：自绘选择框的指示标记。 */
export function ChevronDownIcon({ className = "" }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${base} ${className}`}
    >
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  );
}
