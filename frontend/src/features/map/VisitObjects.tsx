/**
 * 访碑页的实物清单：列出当前地点的馆藏实物，并为带馆藏地的实物提供
 * “在地图中查看地点”入口。选中态由父级 MapPage 维护（selectedPlace），
 * 本组件只渲染列表并回传地点 ID，不保存状态。
 */

import { LocalLink } from "../../components/LocalLink";
import type { ObjectSummary } from "../../api/client";
import { useLocale } from "../../i18n/use-locale";
import { labelOf } from "../../lib/labels";
import { entityLang, entityName } from "../../lib/localized";

export function VisitObjects({
  objects,
  objectTypes,
  selectedPlace,
  onShowPlace,
}: {
  objects: ObjectSummary[];
  objectTypes: Record<string, string>;
  selectedPlace?: string;
  onShowPlace: (placeId: string) => void;
}) {
  const { locale, t } = useLocale();
  return (
    <ul className="visit-list m-0 list-none p-0">
      {objects.map((object) => {
        const title = entityName(object, locale);
        const place = object.collection_place;
        return (
          <li key={object.id} className="flex min-w-0 items-center justify-between gap-2 px-2">
            <LocalLink
              to={`/objects/${object.id}`}
              className="min-w-0 flex-1 py-3 font-zh text-body text-ink hover:text-accent-strong hover:underline"
            >
              <span lang={entityLang(locale)}>{title}</span>
              <span className="block font-kai text-caption text-ink-3">
                {labelOf(objectTypes, object.object_type)}
              </span>
            </LocalLink>
            {place && (
              // 只切换地图选中的馆藏地点，不离开当前列表；aria-current 标记选中态。
              <button
                type="button"
                aria-label={t.visitShowPlaceFor(title)}
                aria-current={selectedPlace === place.id ? "true" : undefined}
                onClick={() => onShowPlace(place.id)}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 font-kai text-caption text-accent-strong hover:underline"
              >
                <svg
                  aria-hidden="true"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                  <circle cx="12" cy="10" r="2.8" />
                </svg>
                {t.visitShowPlace}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
