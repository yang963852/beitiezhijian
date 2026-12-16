/**
 * 地点详情页（T48）：馆藏断言、坐标核实状态与馆藏实物。
 *
 * - 现藏实物与事件地点分属不同页面语义：本页 objects 是现藏实物。
 * - coords_state 为 institution/secondary/unknown（T14 §4.3/§9.5）：
 *   只有机构核实才显示「机构核实」，二手来源显示「二手来源」，
 *   无坐标时不提供地图链接，地点列表仍可访问。
 * - coordinate_meta 作为溯源详情原样展开（自由 JSON）。
 *
 * 数据流：useParams() 获取 :placeId → usePlace(placeId) 获取详情。
 */

import { useParams } from "react-router-dom";
import { LocalLink } from "../components/LocalLink";
import { ApiError } from "../api/client";
import { usePlace } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import {
  BackLink,
  Empty,
  ErrorNotice,
  Fact,
  ArticleSkeleton,
  Section,
  Tag,
} from "../components/ui";
import {
  collectionKindsEn,
  collectionKindsZh,
  labelOf,
  objectTypesEn,
  objectTypesZh,
  placeKindsEn,
  placeKindsZh,
  provinceLabel,
  survivalEn,
  survivalZh,
} from "../lib/labels";
import { missingTranslationLabel, pickLocalizedList } from "../lib/localized";
import { isSafeSourceUrl } from "../lib/url-safety";

/** coordinate_meta 的自由 JSON 值 → 可读文本；对象/数组保留 JSON 结构。 */
function metaText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function PlaceDetailPage() {
  const { t, locale } = useLocale();
  const { placeId } = useParams();
  const query = usePlace(placeId);

  if (!placeId) return <NotFoundPage backTo="/" />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NotFoundPage backTo="/" />;
    }
    return <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />;
  }
  if (!query.data) return <ArticleSkeleton />;
  const place = query.data;
  const kinds = locale === "zh" ? placeKindsZh : placeKindsEn;
  const objectTypes = locale === "zh" ? objectTypesZh : objectTypesEn;
  const survival = locale === "zh" ? survivalZh : survivalEn;
  const collectionKinds = locale === "zh" ? collectionKindsZh : collectionKindsEn;
  const hasCoords = place.longitude !== null && place.latitude !== null;
  // 地点待考优先当前语言；缺译回退另一语言并标注（T66）。
  const notes = pickLocalizedList(place.notes_zh, place.notes_en, locale);
  const notesMissing = notes ? missingTranslationLabel(notes.missing, t) : null;
  const stateTag =
    place.coords_state === "institution" ? (
      <Tag variant="ok">{t.institutionVerifiedLabel}</Tag>
    ) : place.coords_state === "secondary" ? (
      <Tag variant="warn">{t.unverifiedLabel}</Tag>
    ) : (
      <Tag variant="warn">{t.noCoordinatesLabel}</Tag>
    );

  return (
    <article className="page">
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Tag>{labelOf(kinds, place.kind)}</Tag>
          {place.province && <Tag>{provinceLabel(place.province, locale)}</Tag>}
        </p>
        <h1
          lang="zh-Hans"
          className="font-zh font-semibold text-display leading-[1.28] tracking-[0.015em] m-0"
        >
          {place.name_zh}
        </h1>
        {place.name_en && (
          <p lang="en" className="mt-1 text-ink-3 text-label leading-[1.45]">
            {place.name_en}
          </p>
        )}
      </header>

      {/* ── 坐标状态与地图入口 ──────────────────────────── */}
      {hasCoords ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {stateTag}
          <LocalLink
            to={`/?place=${place.id}`}
            className="font-kai text-note text-accent no-underline hover:underline"
          >
            {t.viewOnMap} →
          </LocalLink>
        </div>
      ) : (
        <p className="mt-3 font-kai text-caption text-ink-3">
          {t.coordinateLabel}
          {t.labelSeparator}
          {t.noCoordinatesLabel}
        </p>
      )}

      <p className="mt-3">
        <LocalLink
          to={`/works?place=${place.id}`}
          className="font-kai text-note text-accent no-underline hover:underline"
        >
          {t.relatedWorksLabel} →
        </LocalLink>
      </p>

      {/* ── 坐标元数据（溯源详情原样展示） ──────────────── */}
      {hasCoords && (
        <details className="disclosure mt-3 p-2.5 border border-line rounded-md bg-surface-sunken">
          <summary className="text-ink-2 text-caption font-medium">{t.coordinateLabel}</summary>
          <div className="grid gap-1.5 pt-2">
            <p className="m-0 flex flex-wrap items-center gap-1.5 text-ink-2 text-caption">
              <span className="font-mono text-caption">
                {place.longitude!.toFixed(4)}, {place.latitude!.toFixed(4)}
              </span>
            </p>
            {place.coordinate_meta && (
              <div className="grid gap-1">
                <p className="m-0 text-ink-4 text-micro">{t.coordinateMetaLabel}</p>
                {Object.entries(place.coordinate_meta).map(([key, value]) => (
                  <p key={key} className="m-0 font-kai text-caption text-ink-3">
                    <span className="text-ink-4">{key}</span>
                    {t.labelSeparator}
                    {metaText(value)}
                  </p>
                ))}
              </div>
            )}
          </div>
        </details>
      )}

      {/* ── 事实表 ──────────────────────────────────────── */}
      <dl className="rule-above">
        <Fact term={t.kindLabel}>{labelOf(kinds, place.kind)}</Fact>
        {place.province && (
          <Fact term={t.provinceLabel}>{provinceLabel(place.province, locale)}</Fact>
        )}
        {place.city && <Fact term={t.cityLabel}>{place.city}</Fact>}
        {place.historical_name && (
          <Fact term={t.historicalNameLabel}>
            <span lang="zh-Hans">{place.historical_name}</span>
          </Fact>
        )}
      </dl>

      {/* ── 馆藏实物 ────────────────────────────────────── */}
      <Section title={t.placeObjects} meta={t.placeObjectsHint}>
        {place.objects.length === 0 ? (
          <Empty label={t.noObjects} />
        ) : (
          <ul className="list-none mt-2 p-0 grid gap-1">
            {place.objects.map((object) => (
              <li key={object.id}>
                <LocalLink
                  to={`/objects/${object.id}`}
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
                    {labelOf(objectTypes, object.object_type)} ·{" "}
                    {labelOf(survival, object.survival_status)} ·{" "}
                    {labelOf(collectionKinds, object.collection_kind)}
                  </span>
                </LocalLink>
              </li>
            ))}
          </ul>
        )}
      </Section>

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
            {notes.value.map((note, index) => (
              <li key={index} lang={notes.lang}>
                {note}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* ── 文献来源 ────────────────────────────────────── */}
      {place.sources.length > 0 && (
        <details className="disclosure mt-3.5">
          <summary className="text-accent font-kai text-caption">{t.sourcesLabel}</summary>
          <ul className="list-none mt-2 p-0 grid gap-2.5">
            {place.sources.map((source) => (
              <li
                key={source.id}
                className="min-w-0 wrap-anywhere text-ink-2 text-caption leading-[1.55]"
              >
                <span className="text-ink">{source.title}</span>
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
              </li>
            ))}
          </ul>
        </details>
      )}

      <BackLink to="/" label={t.backHome} />
    </article>
  );
}
