/**
 * 访碑地图首页：地图与碑帖实物列表。
 *
 * 桌面（lg）：列表在左、地图在右，两栏各自 sticky 并独立滚动。
 * 窄屏：地图全宽置顶，碑帖列表可折叠，默认展开。
 * 筛选状态由 URL search params 管理，可分享、可恢复、可前进后退：
 *   ?province=&country=&object_type=&place=&bounds=
 * place 只驱动选中/预览，不进 API 查询键；bounds 拆成四个 API 参数。
 *
 * 地图组件只回调，不写 URL（T11/T18）；T39 起点标记不再直接导航。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LocalLink } from "../components/LocalLink";
import { AtlasMap } from "../features/map/AtlasMap";
import { VisitObjects } from "../features/map/VisitObjects";
import { PlacePreview } from "../features/map/PlacePreview";
import type { MapBounds } from "../features/map/types";
import type { createTiandituAdapter } from "../features/map/tianditu";
import { readStoredRegion, requestCityLocation, writeStoredRegion } from "../features/map/location";
import { useObjects, usePlaces, useRegions } from "../api/queries";
import { overseasCountries, overseasCountryByPlace } from "../config/overseas-places";
import { useLocale } from "../i18n/use-locale";
import { objectTypesEn, objectTypesZh, provinceLabel, type ObjectType } from "../lib/labels";
import {
  PLACES_PARAM_SPEC,
  placesQueryParams,
  useListParams,
  type PlacesParams,
} from "../lib/url-params";
import { Empty, ErrorNotice, ListSkeleton, Select } from "../components/ui";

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

  const { province, country, object_type: objectType, bounds, place: selectedPlace } = values;
  const objectTypes =
    locale === "zh"
      ? { ...objectTypesZh, "original-stele": "碑石", "manuscript-copy": "摹本" }
      : objectTypesEn;
  const regionNames = useMemo(() => new Intl.DisplayNames([locale], { type: "region" }), [locale]);

  const placesQuery = usePlaces(placesQueryParams(values));
  const objectsQuery = useObjects(objectType ? { object_type: objectType } : {});
  const regionsQuery = useRegions();
  const geographicallyFiltered = Boolean(province || country || bounds);
  const { objects, places, scopedPlaces } = useMemo(() => {
    // 地点接口已应用省份与视野范围。用实物的馆藏地 ID 与该结果对齐，
    // 让列表和地图显示同一批结果，且无需为每个收藏地点另发请求。
    const scopedPlaces = (placesQuery.data ?? []).filter(
      (place) => !country || overseasCountryByPlace.get(place.id) === country
    );
    const scopedIds = new Set(scopedPlaces.map((place) => place.id));
    const objects = (objectsQuery.data ?? []).filter(
      (object) =>
        !geographicallyFiltered ||
        (object.collection_place && scopedIds.has(object.collection_place.id))
    );
    const objectPlaceIds = new Set(objects.map((object) => object.collection_place?.id));
    return {
      objects,
      scopedPlaces,
      places: scopedPlaces.filter((place) => objectPlaceIds.has(place.id)),
    };
  }, [country, geographicallyFiltered, objectsQuery.data, placesQuery.data]);
  const isLoading = placesQuery.isLoading || objectsQuery.isLoading;

  // 定位：只移动视野，不写 URL/存储坐标；用户已改变筛选时丢弃迟到结果。
  // 位置只在读者点击「看我附近」后申请（§02）；失败时把焦点交给区域选择。
  const intentSignature = useMemo(() => JSON.stringify(values), [values]);
  const intentSignatureRef = useRef(intentSignature);
  const geoRequestRef = useRef(0);
  const initRef = useRef(false);
  const regionSelectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    intentSignatureRef.current = intentSignature;
  }, [intentSignature]);

  const requestLocation = useCallback(() => {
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
        // 拒绝或失败：保留全国列表，把焦点交给区域选择，读者自己决定看哪里。
        setGeoState("failed");
        regionSelectRef.current?.focus();
      });
  }, []);

  const hasMapIntent = Boolean(province || country || objectType || selectedPlace || bounds);

  // 初始视野优先级（T18 §2.1）：明确链接 > 上次区域 > 全国。
  useEffect(() => {
    if (initRef.current) return;
    if (hasMapIntent) {
      initRef.current = true;
      return;
    }
    if (!regionsQuery.data) return;
    initRef.current = true;
    const stored = readStoredRegion();
    if (stored && (stored.country || regionsQuery.data.provinces.includes(stored.province))) {
      set(stored, { history: "replace" });
    }
  }, [hasMapIntent, regionsQuery.data, set]);

  function changeRegion(next: string) {
    const nextCountry = overseasCountries.find((code) => next === `country:${code}`);
    const nextProvince = nextCountry ? undefined : next || undefined;
    writeStoredRegion(
      nextCountry ? { country: nextCountry } : nextProvince ? { province: nextProvince } : null
    );
    // 地区选择替代旧框选，否则两个不相交的范围会把新地点全部筛掉。
    setPendingBounds(null);
    set(
      { province: nextProvince, country: nextCountry, place: undefined, bounds: undefined },
      { history: "push" }
    );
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
    if (!pendingClearFit || isLoading || !placesQuery.data) return;
    const timer = window.setTimeout(() => {
      setFitNonce((nonce) => nonce + 1);
      setPendingClearFit(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pendingClearFit, isLoading, placesQuery.data]);

  const provinces = regionsQuery.data?.provinces ?? [];
  const showCountries = provinces.includes("overseas") || Boolean(country);

  return (
    <div className="space-y-3">
      <div className="grid gap-4 lg:grid-cols-[clamp(300px,30%,360px)_minmax(0,1fr)] lg:items-start">
        {/* 首页的页面级标题：视觉上隐藏，供读屏与标题层级使用。 */}
        <h1 className="sr-only">{t.navMap}</h1>
        {/* ── 地图：窄屏置顶，桌面 sticky 右栏 ───────────────── */}
        <div
          role="region"
          aria-label={t.mapAttribution}
          className="relative order-1 h-[360px] sm:h-[420px] lg:sticky lg:top-[calc(var(--header-h)+10px)] lg:order-2 lg:h-[calc(100dvh-var(--header-h)-24px)]"
        >
          <AtlasMap
            places={places}
            region={placesQuery.data && objectsQuery.data ? (country ?? province ?? "") : undefined}
            regionPlaces={scopedPlaces}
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
            loading={isLoading}
            onSelectPlace={(id) => set({ place: id })}
            onViewChange={handleViewChange}
            configured={mapConfigured}
            adapterFactory={mapAdapterFactory}
          />
          <button
            type="button"
            onClick={() => requestLocation()}
            disabled={geoState === "locating"}
            className="absolute right-3 top-3 z-10 min-h-[44px] rounded-full border border-line bg-surface px-3 font-kai text-note text-ink-2 shadow-sm hover:text-accent-strong disabled:opacity-60"
          >
            {geoState === "locating" ? t.locating : t.locateMe}
          </button>
          {geoState === "failed" && (
            <p className="absolute right-3 top-[60px] z-10 m-0 max-w-[220px] rounded-md border border-draft-line bg-draft-wash px-2 py-1 font-kai text-caption leading-[1.5] text-draft">
              {t.locateFailed}
            </p>
          )}
          {pendingBounds && (
            <button
              type="button"
              onClick={applyAreaSearch}
              className="absolute left-3 top-3 z-10 min-h-[44px] rounded-full border border-line bg-surface px-3 font-kai text-note text-ink-2 shadow-sm hover:text-accent-strong"
            >
              {t.searchThisArea}
            </button>
          )}
          {values.bounds && (
            <div className="absolute left-3 bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-2 py-1 shadow-sm">
              <span className="font-kai text-caption text-ink-3">{t.areaSearchActive}</span>
              <button
                type="button"
                onClick={clearAreaSearch}
                className="min-h-[36px] font-kai text-caption text-accent-strong hover:underline"
              >
                {t.clearAreaSearch}
              </button>
            </div>
          )}
        </div>

        {/* ── 碑帖实物列表：桌面左栏，窄屏可折叠 ─────────────── */}
        <section
          aria-labelledby="places-heading"
          className="order-2 flex min-w-0 flex-col rounded-xl border border-line-soft bg-surface shadow-sm lg:sticky lg:top-[calc(var(--header-h)+10px)] lg:order-1 lg:h-[calc(100dvh-var(--header-h)-24px)] lg:overflow-hidden"
        >
          <header className="px-3.5 pt-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="places-heading" className="m-0 font-zh text-title font-semibold text-ink">
                {t.visitObjectsTitle}
              </h2>
              <LocalLink
                to="/works"
                className="inline-flex min-h-[44px] items-center gap-1 font-kai text-note text-accent-strong hover:underline"
              >
                {t.findWorks} <span aria-hidden="true">→</span>
              </LocalLink>
            </div>
            <button
              type="button"
              aria-expanded={listOpen}
              aria-controls="place-list"
              onClick={() => setListOpen((open) => !open)}
              className="mt-2 mb-1 min-h-[44px] w-full rounded-full border border-line bg-surface-sunken px-3 font-kai text-note text-ink-2 lg:hidden"
            >
              {listOpen ? t.hideVisitObjects : t.showVisitObjects}
            </button>
          </header>

          <div className="mt-2 space-y-2 px-3.5 pb-3">
            <div className="grid grid-cols-2 gap-2">
              <Select
                ref={regionSelectRef}
                value={country ? `country:${country}` : (province ?? "")}
                onChange={(e) => changeRegion(e.target.value)}
                aria-label={t.visitRegionLabel}
                className="min-w-0"
              >
                <option value="">{t.provinceAll}</option>
                {provinces
                  .filter((name) => name !== "overseas" || (province === "overseas" && !country))
                  .map((name) => (
                    <option key={name} value={name}>
                      {provinceLabel(name, locale)}
                    </option>
                  ))}
                {showCountries && (
                  <optgroup label={t.overseasCountriesLabel}>
                    {overseasCountries.map((code) => (
                      <option key={code} value={`country:${code}`}>
                        {regionNames.of(code)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
              <Select
                value={objectType ?? ""}
                onChange={(e) =>
                  set(
                    {
                      object_type: (e.target.value || undefined) as ObjectType | undefined,
                      place: undefined,
                    },
                    { history: "push" }
                  )
                }
                aria-label={t.visitObjectTypeLabel}
                className="min-w-0"
              >
                <option value="">{t.visitObjectTypeAll}</option>
                {Object.entries(objectTypes).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>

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
            {isLoading && <ListSkeleton rows={6} />}
            {placesQuery.isError && (
              <ErrorNotice
                message={String(placesQuery.error)}
                onRetry={() => placesQuery.refetch()}
              />
            )}
            {objectsQuery.isError && (
              <ErrorNotice
                message={String(objectsQuery.error)}
                onRetry={() => objectsQuery.refetch()}
              />
            )}
            {!isLoading &&
              !placesQuery.isError &&
              !objectsQuery.isError &&
              (objects.length ? (
                <VisitObjects
                  objects={objects}
                  objectTypes={objectTypes}
                  selectedPlace={selectedPlace}
                  onShowPlace={selectFromList}
                />
              ) : (
                <Empty label={t.noVisitObjects} />
              ))}
          </div>
        </section>
      </div>
    </div>
  );
}
