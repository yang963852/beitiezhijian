/**
 * 选中地点预览（T39）：由 URL 中的 place 驱动，读取地点详情与馆藏。
 *
 * 请求由 TanStack Query 以地点 ID 为键，快速 A→B 时不会把 A 的迟到响应
 * 写到 B 上；无效 ID 只影响预览，不影响列表与其他筛选。
 */

import { LocalLink } from "../../components/LocalLink";
import { ApiError } from "../../api/client";
import { usePlace } from "../../api/queries";
import { useLocale } from "../../i18n/use-locale";
import { provinceLabel } from "../../lib/labels";
import { ErrorNotice, Loading, Tag } from "../../components/ui";
import { CloseIcon } from "../../components/icons";

export function PlacePreview({
  placeId,
  onClose,
}: {
  placeId: string | null;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const query = usePlace(placeId ?? undefined);

  if (!placeId) return null;

  if (query.isLoading) {
    return (
      <section className="mx-4 mb-3" aria-label={t.selectedPlaceLabel}>
        <Loading />
      </section>
    );
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <section className="mx-4 mb-3 space-y-1" aria-label={t.selectedPlaceLabel}>
        {notFound ? (
          <p className="font-kai text-note text-ink-3">{t.notFoundTitle}</p>
        ) : (
          <ErrorNotice message={String(query.error)} onRetry={() => query.refetch()} />
        )}
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] font-kai text-note text-accent-strong hover:underline"
        >
          {t.closePreviewLabel}
        </button>
      </section>
    );
  }

  if (!query.data) return null;
  const place = query.data;
  const admin = [provinceLabel(place.province, locale), place.city].filter(Boolean).join(" · ");

  return (
    <section
      aria-label={t.selectedPlaceLabel}
      className="mx-4 mb-3 rounded-md border border-line-soft bg-surface-sunken p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="m-0 font-zh text-lead font-semibold text-ink">{place.name_zh}</h3>
          {place.name_en && (
            <p lang="en" className="m-0 font-sans text-micro text-ink-4">
              {place.name_en}
            </p>
          )}
          {admin && <p className="mt-1 font-kai text-caption text-ink-3">{admin}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.closePreviewLabel}
          className="grid place-items-center min-h-[44px] min-w-[44px] text-ink-3 hover:text-accent-strong"
        >
          <CloseIcon className="text-[0.95rem]" />
        </button>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-1.5 font-kai text-caption text-ink-3">
        <span>{t.objectCountLabel(place.object_count)}</span>
        {place.coords_state === "unknown" ? (
          <Tag variant="warn">{t.noCoordinatesLabel}</Tag>
        ) : place.coords_state === "institution" ? (
          <Tag variant="ok">{t.institutionVerifiedLabel}</Tag>
        ) : (
          <Tag variant="warn">{t.unverifiedLabel}</Tag>
        )}
      </div>

      {place.objects.length > 0 && (
        <div className="mt-2">
          <p className="m-0 font-kai text-micro text-ink-4">{t.placeObjects}</p>
          <ul className="mt-1 list-none space-y-0.5 p-0 font-zh text-note text-ink-2">
            {place.objects.slice(0, 5).map((object) => {
              // 中文专名保留；英文界面优先英文题名，缺译回退中文。
              const title = locale === "en" && object.title_en ? object.title_en : object.title_zh;
              return (
                <li key={object.id} lang={title === object.title_zh ? "zh-Hans" : "en"}>
                  {title}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <LocalLink
        to={`/places/${place.id}`}
        className="mt-2 inline-block font-kai text-note text-accent-strong hover:underline"
      >
        {t.detailLabel} →
      </LocalLink>
    </section>
  );
}
