/**
 * 地点详情页：馆藏断言、坐标元数据与馆藏实物。
 * 旧版误将省份、沿革名标为"朝代"，此处按字段使用正确标签。
 * 使用 .detail 样式，与原始 LocationOverview 组件对应。
 *
 * 数据流：useParams() 获取 :placeId → usePlace(placeId) 获取详情
 *         (含馆藏实物列表 objects 与文献来源 sources)
 */

import { Link, useParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { usePlace } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { NotFoundPage } from "./NotFoundPage";
import { BackLink, Empty, ErrorNotice, Fact, Loading, Section, Tag } from "../components/ui";
import { labelOf, placeKindsEn, placeKindsZh } from "../lib/labels";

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
  if (!query.data) return <Loading />;
  const place = query.data;
  const kinds = locale === "zh" ? placeKindsZh : placeKindsEn;
  const hasCoords = place.longitude !== null && place.latitude !== null;

  return (
    <article className="max-w-[920px] mx-auto">
      <header className="grid gap-1">
        <p className="m-0 mb-2.5 flex flex-wrap items-center gap-1.5">
          <Tag>{labelOf(kinds, place.kind)}</Tag>
          {place.province && <Tag>{place.province}</Tag>}
        </p>
        <h1
          lang="zh-Hans"
          className="font-zh font-semibold text-[clamp(25px,2.1vw,31px)] leading-[1.28] tracking-[0.015em] m-0"
        >
          {place.name_zh}
        </h1>
        {place.name_en && (
          <p lang="en" className="mt-1 text-ink-3 text-[13.5px] leading-[1.45]">
            {place.name_en}
          </p>
        )}
      </header>

      {/* ── 坐标元数据 ──────────────────────────────────── */}
      {hasCoords && (
        <details className="mt-4 p-2.5 border border-line rounded-sm bg-surface-sunken">
          <summary className="cursor-pointer text-ink-2 text-[12.5px] font-medium">
            {t.coordinateLabel}
          </summary>
          <div className="grid gap-1.5 pt-2">
            <p className="m-0 flex flex-wrap items-center gap-1.5 text-ink-2 text-[12.5px]">
              <span className="font-mono text-xs">
                {place.longitude!.toFixed(4)}, {place.latitude!.toFixed(4)}
              </span>
              <Tag variant="warn">{t.unverifiedLabel}</Tag>
            </p>
          </div>
        </details>
      )}

      {/* ── 事实表 ──────────────────────────────────────── */}
      <dl className="mt-5 pt-4 border-t border-line-soft">
        <Fact term={t.kindLabel}>{labelOf(kinds, place.kind)}</Fact>
        {place.province && <Fact term={t.provinceLabel}>{place.province}</Fact>}
        {place.historical_name && <Fact term={t.historicalNameLabel}>{place.historical_name}</Fact>}
      </dl>

      {/* ── 馆藏实物 ────────────────────────────────────── */}
      <Section title={t.placeObjects}>
        {place.objects.length === 0 ? (
          <Empty label={t.noObjects} />
        ) : (
          <ul className="list-none mt-2 p-0 grid gap-1">
            {place.objects.map((o) => (
              <li key={o.id}>
                <Link
                  to={`/objects/${o.id}`}
                  className="block py-[9px] px-1 text-[15px] hover:bg-surface-hover rounded-sm"
                >
                  {o.title_zh}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* ── 待考 ────────────────────────────────────────── */}
      {place.notes_zh.length > 0 && (
        <details className="mt-3.5">
          <summary className="cursor-pointer text-accent font-kai text-[12.5px]">
            {t.notesLabel}
          </summary>
          <ul className="mt-2 pl-[18px] text-[13.5px] text-ink-2 font-reading leading-[1.62] space-y-2">
            {place.notes_zh.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </details>
      )}

      {/* ── 文献来源 ────────────────────────────────────── */}
      {place.sources.length > 0 && (
        <details className="mt-3.5">
          <summary className="cursor-pointer text-accent font-kai text-[12.5px]">
            {t.sourcesLabel}
          </summary>
          <ul className="list-none mt-2 p-0 grid gap-2.5">
            {place.sources.map((s) => (
              <li key={s.id} className="text-ink-2 text-[12.5px] leading-[1.55]">
                <span className="text-ink">{s.title}</span>
                {s.url && (
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent no-underline hover:underline ml-1"
                  >
                    {s.url}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <BackLink to="/" label={t.backHome} />
    </article>
  );
}
