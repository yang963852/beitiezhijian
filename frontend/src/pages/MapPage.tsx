/**
 * 访碑地图首页：地图 + 地点列表双栏布局（T35）。
 *
 * 桌面（lg）：地图在左、列表在右，两栏各自 sticky 并独立滚动。
 * 窄屏：地图全宽置顶（最小高度 320px），地点列表可折叠，默认展开。
 * 筛选状态由 URL search params 管理（?q=&province=&city=&kind=&place=&bounds=），
 * 可分享、可恢复、可前进后退；地图组件只回调，不写 URL（T11/T18）。
 *
 * T36 起列表由 PlaceRow 渲染；T39 起点击列表/地图进入选中预览。
 */

import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AtlasMap } from "../features/map/AtlasMap";
import { usePlaces } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { labelOf, placeKindsEn, placeKindsZh } from "../lib/labels";
import { Empty, ErrorNotice, Loading, Tag } from "../components/ui";

export function MapPage() {
  const { t, locale } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [listOpen, setListOpen] = useState(true);

  const q = searchParams.get("q") ?? "";
  const province = searchParams.get("province") ?? "";
  const city = searchParams.get("city") ?? "";
  const kind = searchParams.get("kind") ?? "";

  const params = useMemo(
    () => ({
      ...(q && { q }),
      ...(province && { province }),
      ...(city && { city }),
      ...(kind && { kind }),
    }),
    [q, province, city, kind]
  );
  const query = usePlaces(params);
  const places = useMemo(() => query.data ?? [], [query.data]);

  /** Format coordinates for display; returns null when no point exists. */
  function coordText(p: { longitude?: number | null; latitude?: number | null }): string {
    if (p.longitude == null || p.latitude == null) return "";
    return `${p.longitude.toFixed(4)}, ${p.latitude.toFixed(4)}`;
  }

  function setFilter(key: "q" | "province" | "city" | "kind", value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] lg:items-start">
      {/* ── 地图：窄屏置顶，桌面 sticky 左栏 ───────────────── */}
      <div
        role="region"
        aria-label={t.mapAttribution}
        className="order-1 h-[360px] sm:h-[420px] lg:sticky lg:top-[68px] lg:h-[calc(100dvh-78px)]"
      >
        <AtlasMap
          places={places}
          selectedPlaceId={null}
          loading={query.isLoading}
          onSelectPlace={(id) => navigate(`/places/${id}`)}
        />
      </div>

      {/* ── 地点列表：桌面右栏，窄屏可折叠 ─────────────────── */}
      <section
        aria-labelledby="places-heading"
        className="order-2 flex min-w-0 flex-col rounded-lg border border-line-soft bg-surface shadow-sm lg:sticky lg:top-[68px] lg:h-[calc(100dvh-78px)] lg:overflow-hidden"
      >
        <header className="px-4 pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="places-heading" className="m-0 font-zh text-base font-semibold text-ink">
              {t.placesTitle}
            </h2>
            <Link to="/works" className="font-kai text-[13px] text-accent-strong hover:underline">
              {t.navWorks} →
            </Link>
          </div>
          <p className="mt-1 font-kai text-[12.5px] leading-[1.6] text-ink-4">{t.mapHint}</p>

          <button
            type="button"
            aria-expanded={listOpen}
            aria-controls="place-list"
            onClick={() => setListOpen((open) => !open)}
            className="mt-2 mb-1 min-h-[44px] w-full rounded-md border border-line bg-surface-sunken px-3 font-kai text-[13px] text-ink-2 lg:hidden"
          >
            {listOpen ? t.hidePlaces : t.showPlaces}
          </button>
        </header>

        <div className="space-y-2 px-4 pb-3">
          <input
            value={q}
            onChange={(e) => setFilter("q", e.target.value)}
            placeholder={t.searchPlaces}
            aria-label={t.searchPlaces}
            className="focus-accent w-full h-[38px] px-3 rounded-sm bg-surface-sunken border border-transparent text-sm font-zh transition-all"
          />
          <select
            value={kind}
            onChange={(e) => setFilter("kind", e.target.value)}
            aria-label={t.kindLabel}
            className="w-full h-[34px] px-2 rounded-sm bg-surface border border-line text-sm font-zh"
          >
            <option value="">{t.kindAll}</option>
            {["institution", "historical-site", "district", "city", "region"].map((k) => (
              <option key={k} value={k}>
                {labelOf(locale === "zh" ? placeKindsZh : placeKindsEn, k)}
              </option>
            ))}
          </select>
        </div>

        <div
          id="place-list"
          className={`min-h-0 flex-1 px-3 pb-4 lg:overflow-y-auto ${
            listOpen ? "block" : "hidden lg:block"
          }`}
        >
          {query.isLoading && <Loading />}
          {query.isError && (
            <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />
          )}
          {!query.isLoading && !query.isError && places.length === 0 && (
            <Empty label={t.noPlaces} />
          )}

          {places.length > 0 && (
            <div className="space-y-2">
              {places.map((p) => (
                <div
                  key={p.id}
                  className="rounded-sm border border-line-soft bg-surface-sunken p-[10px_12px]"
                >
                  <div className="flex items-baseline gap-2">
                    <span lang="zh-Hans" className="m-0 font-zh font-medium text-[15.5px]">
                      {p.name_zh}
                    </span>
                    {p.name_en && (
                      <span lang="en" className="font-sans text-[11.5px] text-ink-4">
                        {p.name_en}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-2">
                    {p.longitude !== null && p.latitude !== null && (
                      <>
                        <span className="font-mono text-xs">{coordText(p)}</span>
                        <Tag variant="warn">{t.unverifiedLabel}</Tag>
                      </>
                    )}
                    <span className="ml-auto font-kai text-ink-4">
                      {labelOf(locale === "zh" ? placeKindsZh : placeKindsEn, p.kind)}
                    </span>
                  </div>
                  {(p.province || p.city) && (
                    <p className="mt-1 font-kai text-xs text-ink-3">
                      {[p.province, p.city].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  <Link
                    to={`/places/${p.id}`}
                    className="mt-2 block font-kai text-[13px] text-accent-strong hover:underline"
                  >
                    {t.explorePlace} →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
