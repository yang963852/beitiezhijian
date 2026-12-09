/**
 * 共享分页导航（T51）：作品检索与编年列表共用同一翻页语义。
 *
 * 页面只负责把 URL 中的 page 写入/删除；本组件不发请求，
 * 只显示当前页、总页数并回调目标页。
 */

import { useLocale } from "../i18n/use-locale";
import { Button } from "./ui";

export function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const { t } = useLocale();
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label={t.pageStatus(page, totalPages)}
      className="flex items-center justify-between gap-3 mt-5"
    >
      <Button variant="default" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t.pagePrevious}
      </Button>
      <span aria-live="polite" className="font-kai text-[13px] text-ink-3">
        {t.pageStatus(page, totalPages)}
      </span>
      <Button variant="default" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        {t.pageNext}
      </Button>
    </nav>
  );
}
