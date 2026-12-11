import { Link } from "react-router-dom";
import type { PlaceSummary } from "../../api/client";
import { usePlacesObjects } from "../../api/queries";
import { Empty, ErrorNotice, ListSkeleton } from "../../components/ui";
import { useLocale } from "../../i18n/use-locale";

export function CityObjects({ city, places }: { city: string; places: PlaceSummary[] }) {
  const { locale, t } = useLocale();
  // 使用已筛选的收藏地点，与地图范围一致。仅向有馆藏记录的地点请求实物。
  const queries = usePlacesObjects(
    places.filter((place) => place.object_count > 0).map((place) => place.id)
  );
  const objects = queries.flatMap((query) => query.data ?? []);
  const pending = queries.some((query) => query.isPending);
  const failed = queries.filter((query) => query.isError);

  return (
    <section aria-labelledby="city-objects-heading">
      <h3 id="city-objects-heading" className="m-0 px-2 pb-2 font-zh text-note font-semibold">
        {t.cityObjectsTitle(city)}
      </h3>
      {objects.length > 0 && (
        <ul className="m-0 list-none divide-y divide-line-soft border-y border-line-soft p-0">
          {objects.map((object) => {
            const englishTitle = locale === "en" && object.title_en;
            return (
              <li key={object.id}>
                <Link
                  to={`/objects/${object.id}`}
                  lang={englishTitle ? "en" : "zh-Hans"}
                  className="flex min-h-[44px] items-center px-2 py-1.5 font-zh text-note text-ink hover:bg-surface-hover hover:text-accent-strong hover:underline"
                >
                  {englishTitle || object.title_zh}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {pending && <ListSkeleton rows={3} />}
      {failed.length > 0 && (
        <ErrorNotice
          message={String(failed[0].error)}
          onRetry={() => failed.forEach((query) => void query.refetch())}
        />
      )}
      {!pending && failed.length === 0 && objects.length === 0 && <Empty label={t.noCityObjects} />}
    </section>
  );
}
