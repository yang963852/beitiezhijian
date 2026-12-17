/**
 * 作品详情页（T47）：完整文字档案。
 *
 * 展示顺序：徽章 → 标题 → 事实表（朝代/创作年代/书体）→ 背景 → 导读 →
 * 署名（角色/确定度/人物链接）→ 考证 → 传世实物（类型/存世/现藏）→
 * 文献来源（含访问日期）→ 编辑按语与待考。
 *
 * 数据流：useParams() 获取 :workId → useWork(workId) 获取作品详情
 *         useObjects({work_id}, {enabled}) 仅在 workId 存在时请求实物。
 */

import { useLocation, useParams } from "react-router-dom";
import { LocalLink } from "../components/LocalLink";
import { ApiError } from "../api/client";
import { useDynasties, useObjects, useWork } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import {
  Badge,
  BackLink,
  Empty,
  ErrorNotice,
  Fact,
  ArticleSkeleton,
  Loading,
  Section,
  Tag,
} from "../components/ui";
import { MarkdownProse } from "../components/MarkdownProse";
import { OriginLine } from "../components/OriginLine";
import { readOriginState } from "../lib/origin";
import {
  attributionRolesEn,
  attributionRolesZh,
  certaintyEn,
  certaintyZh,
  citationLabel,
  claimKindsEn,
  claimKindsZh,
  collectionKindsEn,
  collectionKindsZh,
  dynastyQualifierLabel,
  labelOf,
  locatorLabel,
  objectTypesEn,
  objectTypesZh,
  scriptLabel,
  survivalEn,
  survivalZh,
} from "../lib/labels";
import {
  claimValueText,
  claimVoiceText,
  entityLang,
  entityName,
  missingTranslationLabel,
  pickLocalizedList,
  pickLocalizedText,
  unilingualLabel,
} from "../lib/localized";
import { formatCompositionDate, formatCompositionDateDetail } from "../lib/dates";
import { chronologyLocation, workChronology } from "../lib/chronology";
import { isSafeSourceUrl } from "../lib/url-safety";

/** 确定度标签：确证用 ok，其余（约略/存疑/待考）用 warn。 */
function certaintyVariant(value: string): "ok" | "warn" {
  return value === "documented" || value === "certain" ? "ok" : "warn";
}

export function WorkDetailPage() {
  const { t, locale } = useLocale();
  const { workId } = useParams();
  const location = useLocation();
  const originState = readOriginState(location.state);
  const backTo = originState?.worksList ?? "/works";
  const workQuery = useWork(workId);
  // T47：没有 workId 时不发实物请求（空 work_id 会被后端当成“全部实物”）。
  const objectsQuery = useObjects(
    { work_id: workId ?? "" },
    // 作品不存在/加载失败时不请求实物；没有 workId 时同样不发请求。
    { enabled: Boolean(workId) && workQuery.isSuccess }
  );
  const dynastiesQuery = useDynasties();

  if (!workId) return <NotFoundPage backTo={backTo} backLabel={t.backToWorks} />;
  if (workQuery.isError) {
    if (workQuery.error instanceof ApiError && workQuery.error.status === 404) {
      return <NotFoundPage backTo={backTo} backLabel={t.backToWorks} />;
    }
    return (
      <>
        <OriginLine state={originState} workId={workId} />
        <ErrorNotice message={String(workQuery.error)} onRetry={() => workQuery.refetch()} />
      </>
    );
  }
  if (!workQuery.data) return <ArticleSkeleton />;
  const work = workQuery.data;

  const dynasties = dynastiesQuery.data;
  const dynastyName = work.dynasty_id
    ? (dynasties?.find((d) => d.id === work.dynasty_id)?.[locale] ?? work.dynasty_id)
    : null;

  // 导读按界面语言选择：中文页中文优先；英文页只显示英文，缺译时标注。
  const guide = pickLocalizedText(work.guide_zh, work.guide_en, locale);
  const guideMissing = guide ? missingTranslationLabel(guide.missing, t) : null;

  // 背景同样按界面语言选择，英文缺译时不混入中文原文。
  const background = pickLocalizedText(work.background_zh, work.background_en, locale);
  const backgroundMissing = background ? missingTranslationLabel(background.missing, t) : null;

  // 编辑按语与待考同样只取当前语言；缺译时明确标注。
  const reviewNote = pickLocalizedText(work.review_note_zh, work.review_note_en, locale);
  const notes = pickLocalizedList(work.notes_zh, work.notes_en, locale);
  const reviewMissing = reviewNote ? missingTranslationLabel(reviewNote.missing, t) : null;
  const notesMissing = notes ? missingTranslationLabel(notes.missing, t) : null;
  const reviewMissingLabel = reviewMissing ?? notesMissing;

  const dateText = formatCompositionDate(work.composition_date, locale, work.chronology);
  const dateDetail = formatCompositionDateDetail(work.composition_date, locale, work.chronology);
  // T52：有确年/约年时定位年份；区间、仅朝代、待考与公元前用朝代定位。
  const chronologyLink = chronologyLocation(work);
  const chronologyInfo = workChronology(work);

  const roleLabels = locale === "zh" ? attributionRolesZh : attributionRolesEn;
  const claimKindLabels = locale === "zh" ? claimKindsZh : claimKindsEn;
  const certaintyLabels = locale === "zh" ? certaintyZh : certaintyEn;
  const objectTypeLabels = locale === "zh" ? objectTypesZh : objectTypesEn;
  const survivalLabels = locale === "zh" ? survivalZh : survivalEn;
  const collectionKindLabels = locale === "zh" ? collectionKindsZh : collectionKindsEn;

  const title = entityName(work, locale);
  const script = scriptLabel(work.script, locale);
  const dynastyText = dynastyQualifierLabel(work.dynasty_qualifier, dynastyName, locale);

  return (
    <article className="page">
      <OriginLine state={originState} workId={workId} />
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Badge>{work.study_category === "bei" ? t.studyBei : t.studyTie}</Badge>
        </p>
        <h1
          lang={entityLang(locale)}
          className="font-zh font-semibold text-display leading-[1.28] tracking-[0.015em] m-0"
        >
          {title}
        </h1>
      </header>

      <dl className="rule-above">
        <Fact term={t.dynastyLabel}>{dynastyText}</Fact>
        <Fact term={t.workDateLabel}>
          <span>{dateText}</span>
          {dateDetail && (
            <span className="block mt-0.5 font-kai text-caption text-ink-3">{dateDetail}</span>
          )}
          {chronologyLink && (
            <span className="block mt-0.5">
              <LocalLink
                to={chronologyLink.to}
                className="font-kai text-caption text-accent no-underline hover:underline"
              >
                {chronologyLink.kind === "year" && chronologyLink.year !== null
                  ? chronologyInfo.kind === "approximate"
                    ? t.chronologyViewApproximateYear(chronologyLink.year)
                    : t.chronologyViewYear(chronologyLink.year)
                  : t.chronologyViewDynasty}
              </LocalLink>
            </span>
          )}
        </Fact>
        {script && <Fact term={t.scriptLabel}>{script}</Fact>}
      </dl>

      {background && (
        <Section title={t.backgroundLabel}>
          {background.value && <MarkdownProse markdown={background.value} lang={background.lang} />}
          {backgroundMissing && (
            <p className="mt-2">
              <Tag variant="warn">{backgroundMissing}</Tag>
            </p>
          )}
        </Section>
      )}

      {guide && (
        <Section title={t.guideLabel}>
          {guide.value && <MarkdownProse markdown={guide.value} lang={guide.lang} />}
          {guideMissing && (
            <p className="mt-2">
              <Tag variant="warn">{guideMissing}</Tag>
            </p>
          )}
        </Section>
      )}

      {work.attributions.length > 0 && (
        <Section title={t.attributionLabel}>
          <ul className="list-none mt-3 p-0 grid gap-2.5">
            {work.attributions.map((attribution, index) => {
              // 同一行只显示当前语言的名字；英文缺译时用拼音替代，不再中英并排。
              const primary =
                locale === "zh"
                  ? attribution.name_zh
                  : (attribution.name_en ?? unilingualLabel(attribution.name_zh, locale));
              const note = locale === "zh" ? attribution.note_zh : attribution.note_en;
              return (
                <li
                  key={`${attribution.role}-${attribution.name_zh}-${index}`}
                  className="flex flex-wrap items-baseline gap-1"
                >
                  <span className="min-w-[5em] text-ink-4 text-micro tracking-[0.04em] font-kai">
                    [{labelOf(roleLabels, attribution.role)}]
                  </span>
                  {attribution.person_id ? (
                    <LocalLink
                      to={`/persons/${attribution.person_id}`}
                      lang={entityLang(locale)}
                      className="font-zh text-lead text-accent no-underline hover:underline"
                    >
                      {primary}
                    </LocalLink>
                  ) : (
                    <span lang={entityLang(locale)} className="font-zh text-lead text-ink">
                      {primary}
                    </span>
                  )}
                  <Tag variant={certaintyVariant(attribution.certainty)}>
                    {labelOf(certaintyLabels, attribution.certainty, attribution.certainty)}
                  </Tag>
                  {note && (
                    <span className="basis-full font-kai text-caption text-ink-3">{note}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {work.claims.length > 0 && (
        <Section title={t.claimsLabel}>
          <ul className="list-none mt-3 p-0 grid gap-3.5">
            {work.claims.map((c) => {
              const value = claimValueText(c.value, locale);
              const meta = [
                `[${labelOf(claimKindLabels, c.kind, c.kind)}]`,
                claimVoiceText(c.voice, locale),
                locatorLabel(c.locator, locale),
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={c.id} className="border-l-2 border-line pl-3">
                  {value ? (
                    <p className="m-[3px_0] font-reading text-ink">{value}</p>
                  ) : (
                    <p className="m-[3px_0]">
                      <Tag variant="warn">{t.translationUnavailable}</Tag>
                    </p>
                  )}
                  <span className="block mt-1 font-kai text-caption text-ink-3">{meta}</span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <Section title={t.objectsLabel}>
        {objectsQuery.isLoading && <Loading />}
        {objectsQuery.isError && (
          <ErrorNotice
            message={String(objectsQuery.error)}
            onRetry={() => objectsQuery.refetch()}
          />
        )}
        {objectsQuery.data && objectsQuery.data.length === 0 && <Empty label={t.noObjects} />}
        {objectsQuery.data && objectsQuery.data.length > 0 && (
          <ul className="list-none mt-2 p-0 grid gap-1">
            {objectsQuery.data.map((object) => {
              const collectionKind = labelOf(collectionKindLabels, object.collection_kind);
              // 现藏地名按界面语言选择；英文缺译时用拼音替代，不混入中文。
              const collectionPlaceName = object.collection_place
                ? entityName(object.collection_place, locale)
                : null;
              const meta = [
                labelOf(objectTypeLabels, object.object_type),
                labelOf(survivalLabels, object.survival_status),
                collectionPlaceName
                  ? t.filterChip(collectionKind, collectionPlaceName)
                  : collectionKind,
              ].filter(Boolean);
              return (
                <li key={object.id}>
                  <LocalLink
                    to={`/objects/${object.id}`}
                    state={originState}
                    className="block py-[9px] px-1 hover:bg-surface-hover rounded-sm"
                  >
                    <span lang={entityLang(locale)} className="block text-lead text-ink">
                      {entityName(object, locale)}
                    </span>
                    <span className="block mt-0.5 font-kai text-caption text-ink-3">
                      {meta.join(" · ")}
                    </span>
                  </LocalLink>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {work.sources.length > 0 && (
        <Section title={t.sourcesLabel}>
          <ul className="list-none mt-2 p-0 grid gap-2.5">
            {work.sources.map((source) => (
              <li
                key={source.id}
                className="min-w-0 wrap-anywhere text-ink-2 text-caption leading-[1.55]"
              >
                <span className="text-ink">{citationLabel(source.title, locale)}</span>
                {source.publisher && <span> · {citationLabel(source.publisher, locale)}</span>}
                {source.locator && <span> · {locatorLabel(source.locator, locale)}</span>}
                {source.url &&
                  (isSafeSourceUrl(source.url) ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent no-underline hover:underline ml-1"
                    >
                      {source.url}
                    </a>
                  ) : (
                    <span className="ml-1 font-mono text-micro text-ink-4">{source.url}</span>
                  ))}
                <span className="block text-ink-4">
                  {t.accessedAtLabel}
                  {t.labelSeparator}
                  <time dateTime={source.accessed_at}>{source.accessed_at}</time>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(reviewNote || notes) && (
        <details className="disclosure mt-3.5">
          <summary className="text-accent font-kai text-caption">
            {t.reviewNoteLabel} / {t.notesLabel}
          </summary>
          {reviewMissingLabel && (
            <p className="mt-2">
              <Tag variant="warn">{reviewMissingLabel}</Tag>
            </p>
          )}
          {reviewNote?.value && (
            <p
              lang={reviewNote.lang}
              className="mt-2 text-body text-ink-2 bg-accent-wash p-2.5 rounded-sm"
            >
              {reviewNote.value}
            </p>
          )}
          {notes && notes.value.length > 0 && (
            <ul className="mt-2 pl-[18px] text-label text-ink-2 font-reading leading-[1.62] space-y-2">
              {notes.value.map((note, index) => (
                <li key={index} lang={notes.lang}>
                  {note}
                </li>
              ))}
            </ul>
          )}
        </details>
      )}

      <BackLink
        to={backTo}
        label={t.backToWorks}
        state={originState?.worksList ? { returnWorkId: workId } : undefined}
      />
    </article>
  );
}
