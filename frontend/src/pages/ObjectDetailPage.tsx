/**
 * 实物详情页：馆藏、尺寸、流传、关联、图像与文献来源。
 * 使用 .detail 样式，与原始 ObjectDetail 组件对应。
 * 事实表（.fact）→ 图像 → 流传时间线 → 关联 → 考证 → 待考 → 来源。
 *
 * 数据流：useParams() 获取 :objectId → useObject(objectId) 获取详情
 */

import { Link, useLocation, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useObject, useWork } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import {
  Badge,
  BackLink,
  ErrorNotice,
  Fact,
  ArticleSkeleton,
  Section,
  Tag,
} from "../components/ui";
import { MediaFigure } from "../components/MediaFigure";
import { OriginLine } from "../components/OriginLine";
import { APPROVED_MEDIA_IDS } from "../config/media";
import { type OriginState, readPersonOrigin } from "../lib/origin";
import {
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
import { isSafeSourceUrl } from "../lib/url-safety";

export function ObjectDetailPage() {
  const { t, locale } = useLocale();
  const { objectId } = useParams();
  // §02：读者从书家页一路读到实物时来路仍然保留；直达链接没有 state，不编造。
  const location = useLocation();
  const origin = readPersonOrigin(location.state);
  const originState: OriginState | undefined = origin ? { origin } : undefined;
  const query = useObject(objectId);
  // 所属作品：实物响应只带 work_id，标题按需读取；无实物时不请求。
  const workQuery = useWork(query.data?.work_id);

  if (!objectId) return <NotFoundPage backTo="/" />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NotFoundPage backTo="/" />;
    }
    return <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />;
  }
  if (!query.data) return <ArticleSkeleton />;
  const obj = query.data;
  const labels = locale === "zh" ? objectTypesZh : objectTypesEn;
  const survival = locale === "zh" ? survivalZh : survivalEn;
  const collectionKinds = locale === "zh" ? collectionKindsZh : collectionKindsEn;
  const claimKinds = locale === "zh" ? claimKindsZh : claimKindsEn;

  // 双语字段按界面语言选择；缺译回退另一语言并标注（T66）。
  const collectionNote = pickLocalizedText(obj.collection_note_zh, obj.collection_note_en, locale);
  const collectionNoteMissing = collectionNote
    ? missingTranslationLabel(collectionNote.missing, t)
    : null;
  const notes = pickLocalizedList(obj.notes_zh, obj.notes_en, locale);
  const notesMissing = notes ? missingTranslationLabel(notes.missing, t) : null;
  const collectionPlaceName = obj.collection_place
    ? locale === "zh"
      ? obj.collection_place.name_zh
      : (obj.collection_place.name_en ?? obj.collection_place.name_zh)
    : null;
  const collectionPlaceLang =
    obj.collection_place && locale === "en" && obj.collection_place.name_en ? "en" : "zh-Hans";

  return (
    <article className="page">
      <OriginLine origin={origin} />
      {/* ── 页眉 ────────────────────────────────────────── */}
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Badge>{labelOf(labels, obj.object_type)}</Badge>
          <Tag variant={obj.survival_status === "surviving" ? "ok" : "warn"}>
            {labelOf(survival, obj.survival_status)}
          </Tag>
        </p>
        <h1
          lang="zh-Hans"
          className="font-zh font-semibold text-display leading-[1.28] tracking-[0.015em] m-0"
        >
          {obj.title_zh}
        </h1>
        {obj.title_en && (
          <p lang="en" className="mt-1 text-ink-3 text-label leading-[1.45]">
            {obj.title_en}
          </p>
        )}
      </header>

      {/* ── 事实表 ────────────────────────────────────── */}
      <dl className="rule-above">
        <Fact term={t.belongsToWorkLabel}>
          <Link
            to={`/works/${obj.work_id}`}
            state={originState}
            className="text-accent no-underline hover:underline"
          >
            {workQuery.data?.title_zh ?? t.belongsToWorkLabel}
          </Link>
          {workQuery.data?.title_en && (
            <span lang="en" className="ml-1 text-caption text-ink-4">
              · {workQuery.data.title_en}
            </span>
          )}
        </Fact>
        {obj.collection_place && (
          <Fact term={labelOf(collectionKinds, obj.collection_kind)}>
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <Link
                to={`/places/${obj.collection_place.id}`}
                lang={collectionPlaceLang}
                className="text-accent no-underline hover:underline"
              >
                {collectionPlaceName}
              </Link>
              {obj.collection_place.coords_state === "institution" ? (
                <Tag variant="ok">{t.institutionVerifiedLabel}</Tag>
              ) : obj.collection_place.coords_state === "secondary" ? (
                <Tag variant="warn">{t.unverifiedLabel}</Tag>
              ) : (
                <Tag variant="warn">{t.noCoordinatesLabel}</Tag>
              )}
              {obj.collection_place.coords_state !== "unknown" &&
                obj.collection_kind !== "unknown" && (
                  <Link
                    to={`/?place=${obj.collection_place.id}`}
                    className="font-kai text-caption text-accent no-underline hover:underline"
                  >
                    {t.viewOnMap} →
                  </Link>
                )}
            </span>
          </Fact>
        )}
        {obj.dimensions_raw && <Fact term={t.dimensionsLabel}>{obj.dimensions_raw}</Fact>}
        {obj.catalog_number && (
          <Fact term={t.catalogLabel}>
            <span className="font-mono text-caption">{obj.catalog_number}</span>
          </Fact>
        )}
        <Fact term={t.typeLabel}>{labelOf(labels, obj.object_type)}</Fact>
      </dl>

      {obj.dimensions_note && (
        <p className="mt-2 font-kai text-caption text-ink-3">{obj.dimensions_note}</p>
      )}
      {collectionNote && (
        <p lang={collectionNote.lang} className="mt-1 font-kai text-caption text-ink-3">
          {collectionNote.value}
        </p>
      )}
      {collectionNoteMissing && (
        <p className="mt-1">
          <Tag variant="warn">{collectionNoteMissing}</Tag>
        </p>
      )}

      {/* ── 图像（T49：权利依据 + 延迟加载 + 失败回退） ── */}
      {obj.media.length > 0 && (
        <Section title={t.mediaLabel}>
          {obj.media.map((media, index) => (
            <MediaFigure
              key={media.id}
              media={media}
              approved={APPROVED_MEDIA_IDS.has(media.id)}
              alt={`${locale === "en" && obj.title_en ? obj.title_en : obj.title_zh}${
                obj.media.length > 1 ? ` · ${index + 1}` : ""
              }`}
            />
          ))}
        </Section>
      )}

      {/* ── 流传时间线 ──────────────────────────────────── */}
      {obj.provenance_events.length > 0 && (
        <Section title={t.eventsLabel}>
          <ol className="timeline list-none mt-3.5 p-0">
            {obj.provenance_events.map((e) => {
              // 事件摘要优先当前语言；short_label/place_wording 仍是中文原文。
              const summary = pickLocalizedText(e.summary_zh, e.summary_en, locale);
              const summaryMissing = summary ? missingTranslationLabel(summary.missing, t) : null;
              return (
                <li
                  key={e.id}
                  className="timeline__item relative ml-[5px] py-0 pb-[18px] pl-[18px] border-l border-line last:pb-0 last:border-l-transparent"
                >
                  <span className="timeline__marker absolute left-[-4px] top-[6px] w-[7px] h-[7px] rounded-full bg-accent" />
                  <span className="flex flex-wrap items-baseline gap-1">
                    <span lang="zh-Hans" className="font-semibold text-label tabular-nums">
                      {e.short_label ?? e.type}
                    </span>
                  </span>
                  {summary && (
                    <p lang={summary.lang} className="mt-1.5 text-body leading-[1.62] font-reading">
                      {summary.value}
                    </p>
                  )}
                  {summaryMissing && (
                    <p className="mt-1">
                      <Tag variant="warn">{summaryMissing}</Tag>
                    </p>
                  )}
                  {(e.place_id || e.place_wording) && (
                    <p className="mt-1 font-kai text-caption text-ink-3">
                      {t.historicalPlaceLabel}
                      {t.labelSeparator}
                      {e.place_id ? (
                        <Link
                          to={`/places/${e.place_id}`}
                          lang="zh-Hans"
                          className="text-accent no-underline hover:underline"
                        >
                          {e.place_wording ?? e.short_label ?? t.historicalPlaceLabel}
                        </Link>
                      ) : (
                        <span lang="zh-Hans">{e.place_wording}</span>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </Section>
      )}

      {/* ── 关联实物 ────────────────────────────────────── */}
      {obj.relationships.length > 0 && (
        <Section title={t.relationshipLabel}>
          <ul className="list-none mt-2 p-0 grid gap-1">
            {obj.relationships.map((r) => (
              <li key={r.to_object_id}>
                <Link
                  to={`/objects/${r.to_object_id}`}
                  state={originState}
                  className="block py-[9px] px-1 text-lead hover:bg-surface-hover rounded-sm"
                >
                  {r.type}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* ── 考证 ────────────────────────────────────────── */}
      {obj.claims.length > 0 && (
        <Section title={t.claimsLabel}>
          <ul className="list-none mt-3 p-0 grid gap-3.5">
            {obj.claims.map((c) => (
              <li key={c.id} className="border-l-2 border-line pl-3">
                <p className="m-[3px_0] font-reading text-ink">{c.value}</p>
                <span className="block mt-1 font-kai text-caption text-ink-3">
                  [{labelOf(claimKinds, c.kind, c.kind)}] · {c.locator}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* ── 待考 ────────────────────────────────────────── */}
      {notes && (
        <details className="disclosure mt-3.5">
          <summary className="text-accent font-kai text-caption">{t.notesLabel}</summary>
          {notesMissing && (
            <p className="mt-2">
              <Tag variant="warn">{notesMissing}</Tag>
            </p>
          )}
          <ul className="mt-2 pl-[18px] text-label text-ink-2 font-reading leading-[1.62] space-y-2">
            {notes.value.map((n, i) => (
              <li key={i} lang={notes.lang}>
                {n}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* ── 文献来源 ────────────────────────────────────── */}
      {obj.sources.length > 0 && (
        <details className="disclosure mt-3.5">
          <summary className="text-accent font-kai text-caption">{t.sourcesLabel}</summary>
          <ul className="list-none mt-2 p-0 grid gap-2.5">
            {obj.sources.map((s) => (
              <li
                key={s.id}
                className="min-w-0 wrap-anywhere text-ink-2 text-caption leading-[1.55]"
              >
                <span className="text-ink">{s.title}</span>
                {s.url &&
                  (isSafeSourceUrl(s.url) ? (
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent no-underline hover:underline ml-1"
                    >
                      {s.url}
                    </a>
                  ) : (
                    <span className="ml-1 font-mono text-micro text-ink-4">{s.url}</span>
                  ))}
              </li>
            ))}
          </ul>
        </details>
      )}

      <BackLink to="/" label={t.backHome} />
    </article>
  );
}
