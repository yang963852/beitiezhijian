/**
 * 实物图像（T49）。
 *
 * 可展示条件（三者同时成立）：
 * 1. media.id 已通过内容审核白名单（approved）；
 * 2. rights_evidence 非空（仍保留为证据，不是授权本身）；
 * 3. 地址协议安全（https 或同源路径）。
 *
 * 任一条件不成立时不创建 <img>，因此不会发起图片请求；只展示
 * credit/license/rights_evidence 文字供核对。加载失败时替换为文字回退，
 * 不影响正文。width/height 只在正整数时输出；图片一律延迟加载。
 */

import { useState } from "react";
import type { Media } from "../api/client";
import { useLocale } from "../i18n/use-locale";
import { citationLabel } from "../lib/labels";
import { isSafeImageUrl } from "../lib/url-safety";

function positiveDimension(value: number | null | undefined): number | undefined {
  return Number.isInteger(value) && (value ?? 0) > 0 ? (value as number) : undefined;
}

export function MediaFigure({
  media,
  alt,
  approved,
}: {
  media: Media;
  /** 替代文字由调用方按实物标题构造，不得为空。 */
  alt: string;
  /** 是否已通过 T49 人工授权白名单。 */
  approved: boolean;
}) {
  const { t, locale } = useLocale();
  const [failed, setFailed] = useState(false);
  const resolvedAlt = alt.trim() ? alt : t.mediaLabel;
  const creator = citationLabel(media.creator, locale);
  const credit = citationLabel(media.credit, locale);

  const hasRightsEvidence = Boolean(media.rights_evidence?.trim());
  const safeUrl = isSafeImageUrl(media.asset_path_or_url);
  const displayable = approved && hasRightsEvidence && safeUrl;

  return (
    <figure className="object-media__figure m-0 mb-4">
      {displayable && !failed ? (
        <img
          src={media.asset_path_or_url}
          alt={resolvedAlt}
          width={positiveDimension(media.width)}
          height={positiveDimension(media.height)}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onError={() => setFailed(true)}
          className="object-media__image block w-full h-auto max-h-[70vh] object-contain border border-line-soft rounded-md bg-surface-sunken"
        />
      ) : (
        <p
          role="status"
          className="m-0 p-3 border border-line-soft rounded-md bg-surface-sunken font-kai text-note text-ink-3"
        >
          {approved && !failed ? t.mediaNotPublic : failed ? t.mediaLoadFailed : t.mediaNotApproved}
        </p>
      )}
      <figcaption className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1.5 text-ink-3 text-caption leading-[1.5]">
        {creator && (
          <span>
            {t.mediaCreditLabel}
            {t.labelSeparator}
            {creator}
          </span>
        )}
        {credit && credit !== creator && <span>{credit}</span>}
        {media.license && (
          <span>
            {t.mediaLicenseLabel}
            {t.labelSeparator}
            {media.license}
          </span>
        )}
        {media.acquired_at && (
          <span className="basis-full">
            {t.mediaAcquiredLabel}
            {t.labelSeparator}
            {media.acquired_at}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
