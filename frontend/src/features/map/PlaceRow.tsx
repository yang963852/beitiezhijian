/**
 * 地点列表行（T11 §2.4 / T36）。
 *
 * 展示名称、行政归属、类型、现藏实物数与坐标核实状态；无坐标地点仍保留
 * 详情入口。默认整行链接到 `/places/:id`；T39 起可传 onSelect 让整行选择
 * 地点，并在行尾保留独立的详情链接（避免嵌套链接）。
 */

import { Link } from "react-router-dom";
import type { PlaceSummary } from "../../api/client";
import { useLocale } from "../../i18n/use-locale";
import { labelOf, placeKindsEn, placeKindsZh, provinceLabel } from "../../lib/labels";
import { Tag } from "../../components/ui";

export function PlaceRow({
  place,
  selected = false,
  showCoords = true,
  onSelect,
}: {
  place: PlaceSummary;
  selected?: boolean;
  showCoords?: boolean;
  onSelect?: (placeId: string) => void;
}) {
  const { t, locale } = useLocale();
  const hasCoords = place.longitude !== null && place.latitude !== null;
  const kindLabel = labelOf(locale === "zh" ? placeKindsZh : placeKindsEn, place.kind);
  const admin = [provinceLabel(place.province, locale), place.city].filter(Boolean).join(" · ");

  const body = (
    <>
      <span className="flex flex-wrap items-baseline gap-2">
        <span lang="zh-Hans" className="font-zh text-[15.5px] font-medium text-ink">
          {place.name_zh}
        </span>
        {place.name_en && (
          <span lang="en" className="font-sans text-[11.5px] text-ink-4">
            {place.name_en}
          </span>
        )}
      </span>

      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-kai text-[12.5px] text-ink-2">
        {admin && <span>{admin}</span>}
        <span className="ml-auto text-ink-3">{kindLabel}</span>
      </span>

      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-3">
        <span className="font-kai">{t.objectCountLabel(place.object_count)}</span>
        {hasCoords ? (
          <>
            {showCoords && (
              <span className="font-mono text-[11.5px]">
                {place.longitude!.toFixed(4)}, {place.latitude!.toFixed(4)}
              </span>
            )}
            {place.coords_state === "institution" ? (
              <Tag variant="ok">{t.institutionVerifiedLabel}</Tag>
            ) : (
              <Tag variant="warn">{t.unverifiedLabel}</Tag>
            )}
          </>
        ) : (
          <Tag variant="warn">{t.noCoordinatesLabel}</Tag>
        )}
      </span>
    </>
  );

  const className = `block rounded-sm border p-[10px_12px] transition-colors ${
    selected
      ? "border-accent bg-accent-wash"
      : "border-line-soft bg-surface-sunken hover:bg-surface-hover"
  }`;

  if (onSelect) {
    return (
      <div className={`${className} relative`}>
        <button
          type="button"
          onClick={() => onSelect(place.id)}
          aria-current={selected ? "true" : undefined}
          className="block w-full text-left"
        >
          {body}
          <span className="mt-2 block font-kai text-[13px] text-accent-strong">
            {t.explorePlace} →
          </span>
        </button>
        <Link
          to={`/places/${place.id}`}
          className="absolute right-3 bottom-2 font-kai text-[12px] text-ink-3 hover:text-accent-strong hover:underline"
        >
          {t.detailLabel}
        </Link>
      </div>
    );
  }

  return (
    <Link to={`/places/${place.id}`} className={className}>
      {body}
      <span className="mt-2 block font-kai text-[13px] text-accent-strong">{t.explorePlace} →</span>
    </Link>
  );
}
