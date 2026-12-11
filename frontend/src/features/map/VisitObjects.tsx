import { Link } from "react-router-dom";
import type { ObjectSummary } from "../../api/client";
import { useLocale } from "../../i18n/use-locale";
import { labelOf } from "../../lib/labels";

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
    <ul className="m-0 list-none divide-y divide-line-soft border-y border-line-soft p-0">
      {objects.map((object) => {
        const englishTitle = locale === "en" && object.title_en;
        const title = englishTitle || object.title_zh;
        const place = object.collection_place;
        return (
          <li key={object.id} className="flex min-w-0 items-center justify-between gap-2 px-2">
            <Link
              to={`/objects/${object.id}`}
              className="min-w-0 flex-1 py-2 font-zh text-note text-ink hover:text-accent-strong hover:underline"
            >
              <span lang={englishTitle ? "en" : "zh-Hans"}>{title}</span>
              <span className="block font-kai text-caption text-ink-3">
                {labelOf(objectTypes, object.object_type)}
              </span>
            </Link>
            {place && (
              <button
                type="button"
                aria-label={t.visitShowPlaceFor(title)}
                aria-current={selectedPlace === place.id ? "true" : undefined}
                onClick={() => onShowPlace(place.id)}
                className="min-h-[44px] shrink-0 font-kai text-caption text-accent-strong hover:underline"
              >
                {t.visitShowPlace}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
