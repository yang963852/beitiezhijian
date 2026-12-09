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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AtlasMap } from "../features/map/AtlasMap";
import { PlaceRow } from "../features/map/PlaceRow";
import { PlacePreview } from "../features/map/PlacePreview";
import type { MapBounds } from "../features/map/types";
import type { createTiandituAdapter } from "../features/map/tianditu";
import {
  geolocationDenied,
  markGeolocationDenied,
  readStoredRegion,
  requestCityLocation,
  writeStoredRegion,
} from "../features/map/location";
import { usePlaces, useRegions } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { labelOf, placeKindsEn, placeKindsZh, provinceLabel } from "../lib/labels";
import {
  PLACES_PARAM_SPEC,
  placesQueryParams,
  useListParams,
  type PlacesParams,
} from "../lib/url-params";
import { Empty, ErrorNotice, Loading } from "../components/ui";

export function MapPage({
  mapConfigured,
  mapAdapterFactory,
}: {
  /** 测试/受控环境可覆盖；生产默认读取地图配置。 */
  mapConfigured?: boolean;
  mapAdapterFactory?: typeof createTiandituAdapter;
} = {}) {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<PlacesParams>(PLACES_PARAM_SPEC);
  const [listOpen, setListOpen] = useState(true);
  // 列表点选额外请求聚焦；标记点选只选中，不移动地图（T18/T39）。
  const [focusRequest, setFocusRequest] = useState<{ placeId: string | null; nonce: number }>({
    placeId: null,
    nonce: 0,
  });
  const [geoState, setGeoState] = useState<"idle" | "locating" | "failed">("idle");
  const [viewRequest, setViewRequest] = useState<{
    longitude: number;
    latitude: number;
    zoom: number;
    nonce: number;
    intent: string;
  } | null>(null);
  const [pendingBounds, setPendingBounds] = useState<MapBounds | null>(null);
  const [fitNonce, setFitNonce] = useState(0);
  const [pendingClearFit, setPendingClearFit] = useState(false);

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

  // 定位：只移动视野，不写 URL/存储坐标；用户已改变筛选时丢弃迟到结果。
  const intentSignature = useMemo(() => JSON.stringify(values), [values]);
  const intentSignatureRef = useRef(intentSignature);
  const geoRequestRef = useRef(0);
  const initRef = useRef(false);
  useEffect(() => {
    intentSignatureRef.current = intentSignature;
  }, [intentSignature]);

  const requestLocation = useCallback((manual: boolean) => {
    const requestId = geoRequestRef.current + 1;
    geoRequestRef.current = requestId;
    const startedWith = intentSignatureRef.current;
    setGeoState("locating");

    requestCityLocation()
      .then((point) => {
        if (requestId !== geoRequestRef.current) return;
        if (intentSignatureRef.current !== startedWith) {
          // 用户在请求期间改变了筛选/选中：丢弃迟到结果并复位按钮。
          setGeoState("idle");
          return;
        }
        setViewRequest((previous) => ({
          ...point,
          zoom: 9,
          nonce: (previous?.nonce ?? 0) + 1,
          intent: startedWith,
        }));
        setGeoState("idle");
      })
      .catch(() => {
        if (requestId !== geoRequestRef.current) return;
        if (intentSignatureRef.current !== startedWith) {
          setGeoState("idle");
          return;
        }
        // 自动请求失败后不再自动重复；手动按钮仍可再次尝试。
        markGeolocationDenied();
        setGeoState("failed");
        void manual;
      });
  }, []);

  const hasMapIntent = Boolean(
    values.province || values.city || values.kind || values.q || values.place || values.bounds
  );

  // 初始视野优先级（T18 §2.1）：明确链接 > 上次省市 > 首次定位 > 全国。
  useEffect(() => {
    if (initRef.current) return;
    if (hasMapIntent) {
      initRef.current = true;
      return;
    }
    if (regionsQuery.data) {
      initRef.current = true;
      const stored = readStoredRegion();
      if (stored && regionsQuery.data.provinces.includes(stored.province)) {
        const cities = regionsQuery.data.cities?.[stored.province] ?? [];
        set(
          {
            province: stored.province,
            city: stored.city && cities.includes(stored.city) ? stored.city : undefined,
          },
          { history: "replace" }
        );
        return;
      }
      if (!geolocationDenied()) {
        const timer = window.setTimeout(() => requestLocation(false), 0);
        return () => window.clearTimeout(timer);
      }
      return;
    }
    if (regionsQuery.isError) {
      initRef.current = true;
      if (!geolocationDenied()) {
        const timer = window.setTimeout(() => requestLocation(false), 0);
        return () => window.clearTimeout(timer);
      }
    }
  }, [hasMapIntent, regionsQuery.data, regionsQuery.isError, requestLocation, set]);

  // 城市必须属于当前省份；共享链接中的无效组合静默删除城市，保留其他条件。
  useEffect(() => {
    if (!city || !regionsQuery.data) return;
    const valid = province && (regionsQuery.data.cities?.[province] ?? []).includes(city);
    if (!valid) set({ city: undefined });
  }, [city, province, regionsQuery.data, set]);

  function changeProvince(next: string) {
    if (next) writeStoredRegion({ province: next });
    else writeStoredRegion(null);
    set({ province: next || undefined, city: undefined }, { history: "push" });
  }

  function changeCity(next: string) {
    if (province) {
      writeStoredRegion(next ? { province, city: next } : { province });
    }
    set({ city: next || undefined }, { history: "push" });
  }

  function changeKind(next: string) {
    set({ kind: (next || undefined) as PlacesParams["kind"] }, { history: "push" });
  }

  function selectFromList(placeId: string) {
    set({ place: placeId });
    setFocusRequest((previous) => ({ placeId, nonce: previous.nonce + 1 }));
  }

  function handleViewChange(bounds: MapBounds, reason: "user" | "program") {
    // 程序 focus/fit 不显示“搜索此区域”（T42）；只在用户手势后等待确认。
    setPendingBounds(reason === "user" ? bounds : null);
  }

  function applyAreaSearch() {
    if (!pendingBounds) return;
    const { west, south, east, north } = pendingBounds;
    set({ bounds: [west, south, east, north] }, { history: "push" });
    setPendingBounds(null);
  }

  function clearAreaSearch() {
    set({ bounds: undefined }, { history: "push" });
    setPendingBounds(null);
    // 等恢复后的查询真正返回再 fit，避免对旧的/空的标记层 fit。
    setPendingClearFit(true);
  }

  useEffect(() => {
    if (!pendingClearFit || query.isLoading || !query.data) return;
    const timer = window.setTimeout(() => {
      setFitNonce((nonce) => nonce + 1);
      setPendingClearFit(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pendingClearFit, query.isLoading, query.data]);

  const provinces = regionsQuery.data?.provinces ?? [];
  const cities = province ? (regionsQuery.data?.cities?.[province] ?? []) : [];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] lg:items-start">
      {/* 首页的页面级标题：视觉上隐藏，供读屏与标题层级使用。 */}
      <h1 className="sr-only">{t.navMap}</h1>
      {/* ── 地图：窄屏置顶，桌面 sticky 左栏 ───────────────── */}
      <div
        role="region"
        aria-label={t.mapAttribution}
        className="relative order-1 h-[360px] sm:h-[420px] lg:sticky lg:top-[68px] lg:h-[calc(100dvh-78px)]"
      >
        <AtlasMap
          places={places}
          selectedPlaceId={values.place ?? null}
          focusPlaceId={focusRequest.placeId}
          focusNonce={focusRequest.nonce}
          viewRequest={viewRequest}
          intentSignature={intentSignature}
          fitNonce={fitNonce}
          bounds={
            values.bounds
              ? {
                  west: values.bounds[0],
                  south: values.bounds[1],
                  east: values.bounds[2],
                  north: values.bounds[3],
                }
              : null
          }
          loading={query.isLoading}
          onSelectPlace={(id) => set({ place: id })}
          onViewChange={handleViewChange}
          configured={mapConfigured}
          adapterFactory={mapAdapterFactory}
        />
        <button
          type="button"
          onClick={() => requestLocation(true)}
          disabled={geoState === "locating"}
          className="absolute right-3 top-3 z-10 min-h-[44px] rounded-md border border-line bg-surface px-3 font-kai text-[13px] text-ink-2 shadow-sm hover:text-accent-strong disabled:opacity-60"
        >
          {geoState === "locating" ? t.locating : t.locateMe}
        </button>
        {geoState === "failed" && (
          <p className="absolute right-3 top-[60px] z-10 m-0 max-w-[220px] rounded-md border border-draft-line bg-draft-wash px-2 py-1 font-kai text-[12px] leading-[1.5] text-draft">
            {t.locateFailed}
          </p>
        )}
        {pendingBounds && (
          <button
            type="button"
            onClick={applyAreaSearch}
            className="absolute left-3 top-3 z-10 min-h-[44px] rounded-md border border-line bg-surface px-3 font-kai text-[13px] text-ink-2 shadow-sm hover:text-accent-strong"
          >
            {t.searchThisArea}
          </button>
        )}
        {values.bounds && (
          <div className="absolute left-3 bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-2 py-1 shadow-sm">
            <span className="font-kai text-[12px] text-ink-3">{t.areaSearchActive}</span>
            <button
              type="button"
              onClick={clearAreaSearch}
              className="min-h-[36px] font-kai text-[12px] text-accent-strong hover:underline"
            >
              {t.clearAreaSearch}
            </button>
          </div>
        )}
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
            className="focus-accent w-full min-h-[44px] lg:min-h-[38px] px-3 rounded-sm bg-surface-sunken border border-transparent text-sm font-zh transition-all"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={province}
              onChange={(e) => changeProvince(e.target.value)}
              aria-label={t.provinceLabel}
              className="min-h-[44px] lg:min-h-[34px] min-w-0 px-2 rounded-sm bg-surface border border-line text-sm font-zh"
            >
              <option value="">{t.provinceAll}</option>
              {provinces.map((name) => (
                <option key={name} value={name}>
                  {provinceLabel(name, locale)}
                </option>
              ))}
            </select>
            <select
              value={city}
              onChange={(e) => changeCity(e.target.value)}
              aria-label={t.cityLabel}
              disabled={!province || cities.length === 0}
              className="min-h-[44px] lg:min-h-[34px] min-w-0 px-2 rounded-sm bg-surface border border-line text-sm font-zh disabled:opacity-50"
            >
              <option value="">
                {province && regionsQuery.isSuccess && !cities.length
                  ? t.cityUnavailable
                  : t.cityAll}
              </option>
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
            className="w-full min-h-[44px] lg:min-h-[34px] px-2 rounded-sm bg-surface border border-line text-sm font-zh"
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
