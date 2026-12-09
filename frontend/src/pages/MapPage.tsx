/**
 * 访碑地图首页：三栏工作台布局。
 * 左侧：收藏地点列表（省份分组 + 类型筛选 + 关键词搜索）
 * 中间：天地图（无密钥时降级为 CSS 示意图）
 * 右侧：空态提示（选中后由详情页替换）
 *
 * 桌面端（≥1200px）三栏并排；移动端单栏堆叠。
 *
 * 筛选状态通过 URL search params 管理（?q=&province=&kind=），
 * 可分享、可恢复、可前进后退。
 */

import { useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AtlasMap } from "../features/map/AtlasMap";
import { usePlaces } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { labelOf, placeKindsEn, placeKindsZh } from "../lib/labels";
import { Empty, ErrorNotice, Loading, Pane, Tag } from "../components/ui";

export function MapPage() {
  const { t, locale } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const q = searchParams.get("q") ?? "";
  const province = searchParams.get("province") ?? "";
  const kind = searchParams.get("kind") ?? "";

  const params = useMemo(
    () => ({ ...(q && { q }), ...(province && { province }), ...(kind && { kind }) }),
    [q, province, kind]
  );
  const query = usePlaces(params);
  const places = useMemo(() => query.data ?? [], [query.data]);

  /** Format coordinates for display; returns null when no point exists. */
  function coordText(p: { longitude?: number | null; latitude?: number | null }): string {
    if (p.longitude == null || p.latitude == null) return "";
    return `${p.longitude.toFixed(4)}, ${p.latitude.toFixed(4)}`;
  }

  function setFilter(key: "q" | "province" | "kind", value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[302px_minmax(0,1fr)_minmax(390px,448px)] lg:items-start">
      {/* ── 左栏：收藏地点列表 ─────────────────────────────── */}
      <Pane
        title={t.placesTitle}
        sub={t.mapHint}
        className="lg:sticky lg:top-[68px] lg:h-[calc(100dvh-78px)] overflow-auto"
      >
        <div className="px-4 pb-3 space-y-2">
          <input
            value={q}
            onChange={(e) => setFilter("q", e.target.value)}
            placeholder={t.searchPlaces}
            aria-label={t.searchPlaces}
            className="w-full h-[38px] px-3 rounded-sm bg-surface-sunken border border-transparent text-sm font-zh focus:border-accent focus:bg-surface focus:shadow-[0_0_0_3px_rgba(143,47,34,0.16)] outline-none transition-all"
          />
          <select
            value={kind}
            onChange={(e) => setFilter("kind", e.target.value)}
            aria-label={t.kindLabel}
            className="w-full h-[34px] px-2 rounded-sm bg-surface border border-line text-sm font-zh"
          >
            <option value="">{t.kindAll}</option>
            {["institution", "historical-site", "district"].map((k) => (
              <option key={k} value={k}>
                {labelOf(locale === "zh" ? placeKindsZh : placeKindsEn, k)}
              </option>
            ))}
          </select>
        </div>

        {query.isLoading && <Loading />}
        {query.isError && (
          <div className="px-4">
            <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />
          </div>
        )}
        {!query.isLoading && !query.isError && places.length === 0 && (
          <div className="px-4">
            <Empty label={t.noPlaces} />
          </div>
        )}

        {places.length > 0 && (
          <div className="px-3 pb-4 space-y-2">
            {places.map((p) => (
              <div
                key={p.id}
                className="p-[10px_12px] border border-line-soft rounded-sm bg-surface-sunken"
              >
                <div className="flex items-baseline gap-2">
                  <span lang="zh-Hans" className="font-zh font-medium text-[15.5px] m-0">
                    {p.name_zh}
                  </span>
                  {p.name_en && (
                    <span lang="en" className="font-sans text-[11.5px] text-ink-4">
                      {p.name_en}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[12.5px] text-ink-2">
                  {p.longitude !== null && p.latitude !== null && (
                    <>
                      <span className="font-mono text-xs">{coordText(p)}</span>
                      <Tag variant="warn">{t.unverifiedLabel}</Tag>
                    </>
                  )}
                  <span className="ml-auto text-ink-4 font-kai">
                    {labelOf(locale === "zh" ? placeKindsZh : placeKindsEn, p.kind)}
                  </span>
                </div>
                {p.province && <p className="mt-1 text-xs text-ink-3 font-kai">{p.province}</p>}
                <Link
                  to={`/place/${p.id}`}
                  className="block mt-2 text-accent font-kai text-[13px] hover:underline"
                >
                  {t.explorePlace} →
                </Link>
              </div>
            ))}
          </div>
        )}
      </Pane>

      {/* ── 中栏：天地图 ─────────────────────────────────── */}
      <div className="lg:sticky lg:top-[68px] lg:h-[calc(100dvh-78px)]">
        <AtlasMap
          places={places}
          selectedPlaceId={null}
          loading={query.isLoading}
          onSelectPlace={(id) => navigate(`/place/${id}`)}
        />
      </div>

      {/* ── 右栏：空态提示 ───────────────────────────────── */}
      <Pane className="lg:sticky lg:top-[68px] lg:h-[calc(100dvh-78px)] overflow-y-auto">
        <div className="p-6 text-center text-ink-4 font-kai text-sm">
          <p>{t.mapHint}</p>
          <p className="mt-2 text-xs text-ink-3">{t.mapSelectHint}</p>
          <Link
            to="/works"
            className="inline-block mt-4 text-accent font-kai text-sm hover:underline"
          >
            {t.navWorks} →
          </Link>
        </div>
      </Pane>
    </div>
  );
}
