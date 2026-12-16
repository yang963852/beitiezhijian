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
  claimKindsEn,
  claimKindsZh,
  collectionKindsEn,
  collectionKindsZh,
  labelOf,
  objectTypesEn,
  objectTypesZh,
  survivalEn,
  survivalZh,
} from "../lib/labels";
import { missingTranslationLabel, pickLocalizedList, pickLocalizedText } from "../lib/localized";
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

  // 导读按界面语言回退：缺译时展示可用原文并明确标注，不渲染空占位。
  const guide = (() => {
    const zh = work.guide_zh?.trim();
    const en = work.guide_en?.trim();
    if (locale === "zh") {
      if (zh) return { text: zh, lang: "zh-Hans" as const, missing: null };
      if (en) return { text: en, lang: "en" as const, missing: t.guideMissingZh };
    } else {
      if (en) return { text: en, lang: "en" as const, missing: null };
      if (zh) return { text: zh, lang: "zh-Hans" as const, missing: t.guideMissingEn };
    }
    return null;
  })();

  // 背景同样按界面语言回退：只有英文时也不能被吞掉；缺译时明确标注。
  const background = pickLocalizedText(work.background_zh, work.background_en, locale);
  const backgroundMissing = background ? missingTranslationLabel(background.missing, t) : null;

  // 编辑按语与待考同样优先当前语言；缺译回退另一语言并标注。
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

  return (
    <article className="page">
      <OriginLine state={originState} workId={workId} />
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Badge>{work.study_category === "bei" ? t.studyBei : t.studyTie}</Badge>
        </p>
        <h1
          lang="zh-Hans"
          className="font-zh font-semibold text-display leading-[1.28] tracking-[0.015em] m-0"
        >
          {work.title_zh}
        </h1>
        {work.title_en && (
          <p lang="en" className="mt-1 text-ink-3 text-label leading-[1.45]">
            {work.title_en}
          </p>
        )}
      </header>

      <dl className="rule-above">
        <Fact term={t.dynastyLabel}>{work.dynasty_qualifier ?? dynastyName}</Fact>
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
        {work.script && <Fact term={t.scriptLabel}>{work.script}</Fact>}
      </dl>

      {background && (
        <Section title={t.backgroundLabel}>
          <MarkdownProse markdown={background.value} lang={background.lang} />
          {backgroundMissing && (
            <p className="mt-2">
              <Tag variant="warn">{backgroundMissing}</Tag>
            </p>
          )}
        </Section>
      )}

      {guide && (
        <Section title={t.guideLabel}>
          <MarkdownProse markdown={guide.text} lang={guide.lang} />
          {guide.missing && (
            <p className="mt-2">
              <Tag variant="warn">{guide.missing}</Tag>
            </p>
          )}
        </Section>
      )}

      {work.attributions.length > 0 && (
        <Section title={t.attributionLabel}>
          <ul className="list-none mt-3 p-0 grid gap-2.5">
            {work.attributions.map((attribution, index) => {
              const primaryIsEnglish = locale === "en" && Boolean(attribution.name_en);
              const primary = primaryIsEnglish
                ? (attribution.name_en as string)
                : attribution.name_zh;
              const secondary = primaryIsEnglish ? attribution.name_zh : attribution.name_en;
              const primaryLang = primaryIsEnglish ? "en" : "zh-Hans";
              const secondaryLang = primaryIsEnglish ? "zh-Hans" : "en";
              const note =
                locale === "zh"
                  ? attribution.note_zh
                  : (attribution.note_en ?? attribution.note_zh);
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
                      lang={primaryLang}
                      className="font-zh text-lead text-accent no-underline hover:underline"
                    >
                      {primary}
                    </LocalLink>
                  ) : (
                    <span lang={primaryLang} className="font-zh text-lead text-ink">
                      {primary}
                    </span>
                  )}
                  {secondary && secondary !== primary && (
                    <span lang={secondaryLang} className="text-caption text-ink-4">
                      · {secondary}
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
            {work.claims.map((c) => (
              <li key={c.id} className="border-l-2 border-line pl-3">
                <p className="m-[3px_0] font-reading text-ink">{c.value}</p>
                <span className="block mt-1 font-kai text-caption text-ink-3">
                  [{labelOf(claimKindLabels, c.kind, c.kind)}] · {c.voice ?? "—"} · {c.locator}
                </span>
              </li>
            ))}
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
              // 现藏地名按界面语言选择；缺英文名时保留中文专名。
              const collectionPlaceName = object.collection_place
                ? locale === "zh"
                  ? object.collection_place.name_zh
                  : (object.collection_place.name_en ?? object.collection_place.name_zh)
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
                    <span lang="zh-Hans" className="block text-lead text-ink">
                      {object.title_zh}
                    </span>
                    {object.title_en && (
                      <span lang="en" className="block font-sans text-caption text-ink-3">
                        {object.title_en}
                      </span>
                    )}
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
                <span className="text-ink">{source.title}</span>
                {source.publisher && <span> · {source.publisher}</span>}
                {source.locator && <span> · {source.locator}</span>}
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
          {reviewNote && (
            <p
              lang={reviewNote.lang}
              className="mt-2 text-body text-ink-2 bg-accent-wash p-2.5 rounded-sm"
            >
              {reviewNote.value}
            </p>
          )}
          {notes && (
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
