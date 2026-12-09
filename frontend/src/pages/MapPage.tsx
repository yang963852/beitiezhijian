/**
 * 访碑地图首页：地图 + 地点列表双栏布局（T35/T36）。
 *
 * 桌面（lg）：地图在左、列表在右，两栏各自 sticky 并独立滚动。
 * 窄屏：地图全宽置顶（最小高度 320px），地点列表可折叠，默认展开。
 * 筛选状态由 URL search params 管理，可分享、可恢复、可前进后退：
 *   ?province=&city=&kind=&q=&place=&bounds=
 * place 只驱动选中/预览，不进 API 查询键；bounds 拆成四个 API 参数。
 *
 * 地图组件只回调，不写 URL（T11/T18）；T39 起点标记不再直接导航。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AtlasMap } from "../features/map/AtlasMap";
import { PlaceRow } from "../features/map/PlaceRow";
import { PlacePreview } from "../features/map/PlacePreview";
import { usePlaces, useRegions } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { labelOf, placeKindsEn, placeKindsZh } from "../lib/labels";
import {
  PLACES_PARAM_SPEC,
  placesQueryParams,
  useListParams,
  type PlacesParams,
} from "../lib/url-params";
import { Empty, ErrorNotice, Loading } from "../components/ui";

export function MapPage() {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<PlacesParams>(PLACES_PARAM_SPEC);
  const [listOpen, setListOpen] = useState(true);
  // 列表点选额外请求聚焦；标记点选只选中，不移动地图（T18/T39）。
  const [focusRequest, setFocusRequest] = useState<{ placeId: string | null; nonce: number }>({
    placeId: null,
    nonce: 0,
  });

  const q = values.q ?? "";
  const province = values.province ?? "";
  const city = values.city ?? "";
  const kind = values.kind ?? "";

  const params = useMemo(() => placesQueryParams(values), [values]);
  const query = usePlaces(params);
  const regionsQuery = useRegions();
  const places = useMemo(() => query.data ?? [], [query.data]);

  // 文本输入：首键建立返回点，其后 replace（T10/T27）。
  const editPushed = useRef(false);

  // 城市必须属于当前省份；共享链接中的无效组合静默删除城市，保留其他条件。
  useEffect(() => {
    if (!city || !regionsQuery.data) return;
    const valid = province && (regionsQuery.data.cities?.[province] ?? []).includes(city);
    if (!valid) set({ city: undefined });
  }, [city, province, regionsQuery.data, set]);

  function changeProvince(next: string) {
    set({ province: next || undefined, city: undefined }, { history: "push" });
  }

  function changeCity(next: string) {
    set({ city: next || undefined }, { history: "push" });
  }

  function changeKind(next: string) {
    set({ kind: (next || undefined) as PlacesParams["kind"] }, { history: "push" });
  }

  function selectFromList(placeId: string) {
    set({ place: placeId });
    setFocusRequest((previous) => ({ placeId, nonce: previous.nonce + 1 }));
  }

  const provinces = regionsQuery.data?.provinces ?? [];
  const cities = province ? (regionsQuery.data?.cities?.[province] ?? []) : [];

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
          selectedPlaceId={values.place ?? null}
          focusPlaceId={focusRequest.placeId}
          focusNonce={focusRequest.nonce}
          loading={query.isLoading}
          onSelectPlace={(id) => set({ place: id })}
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
            onChange={(e) => {
              const next = e.target.value || undefined;
              if (!editPushed.current) {
                editPushed.current = true;
                set({ q: next }, { history: "push" });
              } else {
                set({ q: next });
              }
            }}
            onFocus={() => {
              editPushed.current = false;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.currentTarget.blur();
              }
            }}
            placeholder={t.searchPlaces}
            aria-label={t.searchPlaces}
            className="focus-accent w-full h-[38px] px-3 rounded-sm bg-surface-sunken border border-transparent text-sm font-zh transition-all"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={province}
              onChange={(e) => changeProvince(e.target.value)}
              aria-label={t.provinceLabel}
              className="h-[34px] min-w-0 px-2 rounded-sm bg-surface border border-line text-sm font-zh"
            >
              <option value="">{t.provinceAll}</option>
              {provinces.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={city}
              onChange={(e) => changeCity(e.target.value)}
              aria-label={t.cityLabel}
              disabled={!province || cities.length === 0}
              className="h-[34px] min-w-0 px-2 rounded-sm bg-surface border border-line text-sm font-zh disabled:opacity-50"
            >
              <option value="">{t.cityAll}</option>
              {cities.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <select
            value={kind}
            onChange={(e) => changeKind(e.target.value)}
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

          {regionsQuery.isError && (
            <ErrorNotice
              message={String(regionsQuery.error)}
              onRetry={() => regionsQuery.refetch()}
            />
          )}
        </div>

        <PlacePreview placeId={values.place ?? null} onClose={() => set({ place: undefined })} />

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
              {places.map((place) => (
                <PlaceRow
                  key={place.id}
                  place={place}
                  selected={values.place === place.id}
                  onSelect={selectFromList}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
