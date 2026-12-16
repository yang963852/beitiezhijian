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

import type { Ref } from "react";
import { ChevronDownIcon } from "./icons";
import { LocalLink } from "./LocalLink";
import type { WorkSummary } from "../api/client";
import type { Locale } from "../i18n/use-locale";
import { useLocale } from "../i18n/use-locale";
import { formatCompositionDate } from "../lib/dates";

export function WorkCard({
  work,
  locale,
  showDate = false,
  showCategory = false,
  showObjectStats = true,
  indexLabel,
  className = "",
  state,
  ref,
}: {
  work: WorkSummary;
  /** 页面当前语言：决定年代文案，不改变中文专名的展示。 */
  locale: Locale;
  showDate?: boolean;
  showCategory?: boolean;
  showObjectStats?: boolean;
  /** CJK 编号（检索页的目录感）；不传则不渲染编号列。 */
  indexLabel?: string;
  className?: string;
  /** 来路（§02）：经路由 state 传给作品详情，不写 URL。 */
  state?: unknown;
  ref?: Ref<HTMLAnchorElement>;
}) {
  const { t } = useLocale();
  return (
    <LocalLink
      ref={ref}
      to={`/works/${work.id}`}
      state={state}
      className={`work-row row-accent ${className}`}
    >
      {indexLabel !== undefined && (
        <span className="work-index font-kai text-note text-ink-3" aria-hidden>
          {indexLabel}
        </span>
      )}
      {showDate && (
        <span className="work-date font-kai text-body text-ink-2">
          {formatCompositionDate(work.composition_date, locale, work.chronology)}
        </span>
      )}
      <span className="work-title">
        <span lang="zh-Hans" className="block font-zh font-semibold text-title leading-[1.55]">
          {work.title_zh}
        </span>
        {work.title_en && (
          <span lang="en" className="font-sans text-caption text-ink-3 block mt-0.5">
            {work.title_en}
          </span>
        )}
      </span>
      <span className="work-meta font-kai text-note text-ink-3">
        {showCategory && (work.study_category === "bei" || work.study_category === "tie") && (
          <span className="work-category">
            {work.study_category === "bei" ? t.studyBei : t.studyTie}
          </span>
        )}
        {work.script && <span>{work.script}</span>}
        {/* 拓本、墨迹等均计入实物，不据此断言原石存世。 */}
        {showObjectStats && work.object_count > 0 && (
          <span className="tabular-nums">
            {t.survivingLabel} {work.surviving_object_count}/{work.object_count}
          </span>
        )}
      </span>
      <ChevronDownIcon className="work-arrow -rotate-90 text-ink-3" />
    </LocalLink>
  );
}
