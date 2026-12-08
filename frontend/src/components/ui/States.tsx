/**
 * 共享数据状态组件：加载中、空态、错误提示、返回链接。
 * 每个页面渲染这些组件而非各自手写相同标记。
 * 所有文案通过 useLocale() 获取，支持中英切换。
 */

import { useLocale } from "../../i18n/use-locale";

/** 加载中状态：显示"加载中…"或自定义标签 */
export function Loading({ label }: { label?: string }) {
  const { t } = useLocale();
  return (
    <p className="loading" role="status">
      {label ?? t.loading}
    </p>
  );
}

/** 空态：显示"暂无内容。"或自定义标签 */
export function Empty({ label }: { label?: string }) {
  const { t } = useLocale();
  return (
    <p className="empty" role="status">
      {label ?? t.empty}
    </p>
  );
}

/** 错误提示：显示"数据加载失败：{message}"，可选重新加载按钮 */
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
    <div className="notice" role="alert">
      <p>{t.loadError(message)}</p>
      {onRetry && (
        <p>
          <button type="button" onClick={onRetry}>
            {retryLabel ?? t.retry}
          </button>
        </p>
      )}
    </div>
  );
}

/** 返回链接：默认"返回地图"，可自定义链接文字 */
export function BackLink({ to, label }: { to: string; label?: string }) {
  const { t } = useLocale();
  return (
    <p className="back">
      <a href={to}>{label ?? t.backHome}</a>
    </p>
  );
}
