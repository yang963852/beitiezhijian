/**
 * 共享作品预览行（T45 / T11 §2.2）。
 *
 * 只展示调用方传入的 WorkSummary，不发任何请求。检索页、编年页与
 * 书家页共用同一展示口径：
 * - 中文专名 + 可选英文名；
 * - 年代按 raw 优先规则（showDate 开启时）；
 * - 实物统计为中性数字（存世数/总数），绝不断言「存世原石」；
 * - 整卡是作品详情链接，键盘可直接访问。
 */

import { Link } from "react-router-dom";
import type { WorkSummary } from "../api/client";
import type { Locale } from "../i18n/use-locale";
import { useLocale } from "../i18n/use-locale";
import { formatCompositionDate } from "../lib/dates";

export function WorkCard({
  work,
  locale,
  showDate = false,
  showObjectStats = true,
  indexLabel,
  className = "",
}: {
  work: WorkSummary;
  /** 页面当前语言：决定年代文案，不改变中文专名的展示。 */
  locale: Locale;
  showDate?: boolean;
  showObjectStats?: boolean;
  /** CJK 编号（检索页的目录感）；不传则不渲染编号列。 */
  indexLabel?: string;
  className?: string;
}) {
  const { t } = useLocale();
  const meta: string[] = [];
  if (showDate) {
    meta.push(formatCompositionDate(work.composition_date, locale, work.chronology));
  }
  if (work.script) {
    meta.push(work.script);
  }
  if (showObjectStats && work.object_count > 0) {
    // 中性统计：拓本/墨迹均计存世，不在这里判断载体类型。
    meta.push(`${t.survivingLabel} ${work.surviving_object_count}/${work.object_count}`);
  }

  return (
    <Link
      to={`/works/${work.id}`}
      className={`row-accent grid ${
        indexLabel === undefined ? "" : "grid-cols-[1.55rem_minmax(0,1fr)]"
      } gap-[0.45rem] py-[0.55rem] pr-[0.55rem] border-b border-line-soft transition-colors ${className}`}
    >
      {indexLabel !== undefined && (
        <span
          className="text-ink-3 font-kai text-[0.72rem] leading-[1.5] text-right opacity-85"
          aria-hidden
        >
          {indexLabel}
        </span>
      )}
      <span className="block min-w-0">
        <span
          lang="zh-Hans"
          className="font-zh font-medium text-base text-ink leading-[1.55] block break-words"
        >
          {work.title_zh}
        </span>
        {work.title_en && (
          <span lang="en" className="font-sans text-xs text-ink-3 block mt-0.5 break-words">
            {work.title_en}
          </span>
        )}
        {meta.length > 0 && (
          <span className="font-kai text-[0.78rem] text-ink-3 mt-0.5 block break-words">
            {meta.join(" · ")}
          </span>
        )}
      </span>
    </Link>
  );
}
