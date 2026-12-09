/**
 * 实物详情页：馆藏、尺寸、流传、关联、图像与文献来源。
 * 使用 .detail 样式，与原始 ObjectDetail 组件对应。
 * 事实表（.fact）→ 图像 → 流传时间线 → 关联 → 考证 → 待考 → 来源。
 *
 * 数据流：useParams() 获取 :objectId → useObject(objectId) 获取详情
 */

import { Link, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { useObject, useWork } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import { Badge, BackLink, ErrorNotice, Fact, Loading, Section, Tag } from "../components/ui";
import {
  collectionKindsEn,
  collectionKindsZh,
  labelOf,
  objectTypesEn,
  objectTypesZh,
  survivalEn,
  survivalZh,
} from "../lib/labels";
import { isSafeSourceUrl } from "../lib/url-safety";

export function ObjectDetailPage() {
  const { t, locale } = useLocale();
  const { objectId } = useParams();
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
  if (!query.data) return <Loading />;
  const obj = query.data;
  const labels = locale === "zh" ? objectTypesZh : objectTypesEn;
  const survival = locale === "zh" ? survivalZh : survivalEn;
  const collectionKinds = locale === "zh" ? collectionKindsZh : collectionKindsEn;

  return (
    <article className="max-w-[920px] mx-auto">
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
          className="font-zh font-semibold text-[clamp(25px,2.1vw,31px)] leading-[1.28] tracking-[0.015em] m-0"
        >
          {obj.title_zh}
        </h1>
        {obj.title_en && (
          <p lang="en" className="mt-1 text-ink-3 text-[13.5px] leading-[1.45]">
            {obj.title_en}
          </p>
        )}
      </header>

      {/* ── 事实表 ────────────────────────────────────── */}
      <dl className="mt-5 pt-4 border-t border-line-soft">
        <Fact term={t.belongsToWorkLabel}>
          <Link to={`/works/${obj.work_id}`} className="text-accent no-underline hover:underline">
            {workQuery.data?.title_zh ?? t.belongsToWorkLabel}
          </Link>
          {workQuery.data?.title_en && (
            <span lang="en" className="ml-1 text-xs text-ink-4">
              · {workQuery.data.title_en}
            </span>
          )}
        </Fact>
        {obj.collection_place && (
          <Fact term={labelOf(collectionKinds, obj.collection_kind)}>
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <Link
                to={`/places/${obj.collection_place.id}`}
                className="text-accent no-underline hover:underline"
              >
                {obj.collection_place.name_zh}
              </Link>
              {obj.collection_place.coords_state === "institution" ? (
                <Tag variant="ok">{t.institutionVerifiedLabel}</Tag>
              ) : obj.collection_place.coords_state === "secondary" ? (
                <Tag variant="warn">{t.unverifiedLabel}</Tag>
              ) : (
                <Tag variant="warn">{t.noCoordinatesLabel}</Tag>
              )}
              {obj.collection_place.coords_state !== "unknown" && (
                <Link
                  to={`/?place=${obj.collection_place.id}`}
                  className="font-kai text-[12.5px] text-accent no-underline hover:underline"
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
            <span className="font-mono text-xs">{obj.catalog_number}</span>
          </Fact>
        )}
        <Fact term={t.typeLabel}>{labelOf(labels, obj.object_type)}</Fact>
      </dl>

      {obj.dimensions_note && (
        <p className="mt-2 font-kai text-xs text-ink-3">{obj.dimensions_note}</p>
      )}
      {obj.collection_note_zh && (
        <p className="mt-1 font-kai text-xs text-ink-3">{obj.collection_note_zh}</p>
      )}

      {/* ── 图像 ────────────────────────────────────────── */}
      {obj.media.length > 0 && (
        <Section title={t.mediaLabel}>
          {obj.media.map((m) => (
            <figure key={m.id} className="object-media__figure m-0 mb-4">
              <img
                src={m.asset_path_or_url}
                alt={obj.title_zh}
                width={m.width ?? undefined}
                height={m.height ?? undefined}
                loading="lazy"
                className="object-media__image block w-full h-auto max-h-[70vh] object-contain border border-line-soft rounded-sm bg-surface-sunken"
              />
              <figcaption className="flex flex-wrap gap-1 mt-1.5 text-ink-3 text-xs leading-[1.5]">
                <span>{m.credit}</span>
                {m.license && <span> · {m.license}</span>}
              </figcaption>
            </figure>
          ))}
        </Section>
      )}

      {/* ── 流传时间线 ──────────────────────────────────── */}
      {obj.provenance_events.length > 0 && (
        <Section title={t.eventsLabel}>
          <ol className="timeline list-none mt-3.5 p-0">
            {obj.provenance_events.map((e) => (
              <li
                key={e.id}
                className="timeline__item relative ml-[5px] py-0 pb-[18px] pl-[18px] border-l border-line last:pb-0 last:border-l-transparent"
              >
                <span className="timeline__marker absolute left-[-4px] top-[6px] w-[7px] h-[7px] rounded-full bg-accent" />
                <span className="flex flex-wrap items-baseline gap-1">
                  <span className="font-semibold text-[13.5px] tabular-nums">
                    {e.short_label ?? e.type}
                  </span>
                </span>
                {(e.summary_zh ?? e.summary_en) && (
                  <p className="mt-1.5 text-[14px] leading-[1.62] font-reading">
                    {e.summary_zh ?? e.summary_en}
                  </p>
                )}
                {(e.place_id || e.place_wording) && (
                  <p className="mt-1 font-kai text-xs text-ink-3">
                    {t.historicalPlaceLabel}：
                    {e.place_id ? (
                      <Link
                        to={`/places/${e.place_id}`}
                        className="text-accent no-underline hover:underline"
                      >
                        {e.place_wording ?? e.short_label ?? t.historicalPlaceLabel}
                      </Link>
                    ) : (
                      e.place_wording
                    )}
                  </p>
                )}
              </li>
            ))}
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
                  className="block py-[9px] px-1 text-[15px] hover:bg-surface-hover rounded-sm"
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
                <span className="block mt-1 font-kai text-xs text-ink-3">
                  [{c.kind}] · {c.locator}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* ── 待考 ────────────────────────────────────────── */}
      {obj.notes_zh.length > 0 && (
        <details className="mt-3.5">
          <summary className="cursor-pointer text-accent font-kai text-[12.5px]">
            {t.notesLabel}
          </summary>
          <ul className="mt-2 pl-[18px] text-[13.5px] text-ink-2 font-reading leading-[1.62] space-y-2">
            {obj.notes_zh.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </details>
      )}

      {/* ── 文献来源 ────────────────────────────────────── */}
      {obj.sources.length > 0 && (
        <details className="mt-3.5">
          <summary className="cursor-pointer text-accent font-kai text-[12.5px]">
            {t.sourcesLabel}
          </summary>
          <ul className="list-none mt-2 p-0 grid gap-2.5">
            {obj.sources.map((s) => (
              <li key={s.id} className="text-ink-2 text-[12.5px] leading-[1.55]">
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
                    <span className="ml-1 font-mono text-[11px] text-ink-4">{s.url}</span>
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
