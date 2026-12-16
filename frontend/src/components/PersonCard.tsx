/**
 * 共享书家预览行（T59 / T16 §4）。
 *
 * 只展示调用方传入的 PersonSummary，不发任何请求：
 * - 中文姓名（英文名作副行）+ 别号 + 可选朝代；
 * - calligrapher_state 与原始角色/确定度标签，避免把争议署名读成确证；
 * - 最多三条 works_preview，明确是“署名作品”而非“代表作”；
 * - 只有实物署名时显示实物数量，不因无作品而隐藏人物。
 */

import { LocalLink } from "./LocalLink";
import type { PersonSummary } from "../api/client";
import type { Locale } from "../i18n/use-locale";
import { useLocale } from "../i18n/use-locale";
import {
  attributionRolesEn,
  attributionRolesZh,
  calligrapherStatesEn,
  calligrapherStatesZh,
  certaintyEn,
  certaintyZh,
  labelOf,
} from "../lib/labels";
import { Tag } from "./ui";

export function PersonCard({
  person,
  locale,
  dynastyName,
  showDynasty = true,
  starSearch,
}: {
  person: PersonSummary;
  /** 当前界面语言：决定标签与朝代文案，不改变中文专名。 */
  locale: Locale;
  dynastyName?: string | null;
  /** 图录分组标题已含朝代时可关闭。 */
  showDynasty?: boolean;
  /** 从星图进入详情时，保留原来的朝代与选中星球。 */
  starSearch?: string;
}) {
  const { t } = useLocale();
  const stateLabels = locale === "zh" ? calligrapherStatesZh : calligrapherStatesEn;
  const roleLabels = locale === "zh" ? attributionRolesZh : attributionRolesEn;
  const certaintyLabels = locale === "zh" ? certaintyZh : certaintyEn;
  // 新字段带默认值；对旧缓存/旧后端响应也保持页面可用。
  const roles = person.roles ?? [];
  const worksPreview = person.works_preview ?? [];
  const objectCount = person.attributed_object_count ?? 0;

  const meta: string[] = [];
  if (showDynasty && dynastyName) meta.push(dynastyName);
  if (roles.length > 0) {
    meta.push(roles.map((role) => labelOf(roleLabels, role)).join(" · "));
  }

  return (
    <article className="py-[10px] px-1 border-b border-line-soft last:border-b-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <LocalLink
          to={`/persons/${person.id}`}
          state={starSearch ? { starSearch } : undefined}
          className="font-zh font-medium text-title text-ink no-underline hover:text-accent hover:underline"
        >
          <span lang="zh-Hans">{person.title_zh}</span>
          {person.title_en && (
            <span lang="en" className="ml-2 font-sans text-caption text-ink-3">
              {person.title_en}
            </span>
          )}
        </LocalLink>
        <Tag>{labelOf(stateLabels, person.calligrapher_state)}</Tag>
        {person.state === "draft" && <Tag variant="warn">{t.draftLabel}</Tag>}
      </div>

      {person.aliases.length > 0 && (
        <p className="mt-0.5 mb-0 font-kai text-caption text-ink-3">{person.aliases.join(" · ")}</p>
      )}

      {meta.length > 0 && (
        <p className="mt-0.5 mb-0 font-kai text-caption text-ink-3">{meta.join(" · ")}</p>
      )}

      {worksPreview.length > 0 && (
        <div className="mt-1 font-kai text-caption text-ink-3">
          <span className="text-ink-4">
            {t.personWorksPreviewLabel}
            {t.labelSeparator}
          </span>
          <span className="inline-flex flex-wrap gap-x-2 gap-y-0.5">
            {worksPreview.map((work) => (
              <LocalLink
                key={work.id}
                to={`/works/${work.id}`}
                className="text-accent no-underline hover:underline"
              >
                <span lang="zh-Hans">{work.title_zh}</span>
                {work.title_en && (!starSearch || locale === "en") && (
                  <span lang="en" className="ml-1">
                    {work.title_en}
                  </span>
                )}
                <span className="ml-1 text-ink-4">
                  {locale === "zh"
                    ? `（${labelOf(roleLabels, work.role)} · ${labelOf(
                        certaintyLabels,
                        work.certainty,
                        work.certainty
                      )}）`
                    : ` (${labelOf(roleLabels, work.role)} · ${labelOf(
                        certaintyLabels,
                        work.certainty,
                        work.certainty
                      )})`}
                </span>
              </LocalLink>
            ))}
          </span>
        </div>
      )}

      {worksPreview.length === 0 && objectCount > 0 && (
        <p className="mt-1 mb-0 font-kai text-caption text-ink-3">
          {t.personObjectCount(objectCount)}
        </p>
      )}
    </article>
  );
}
