/**
 * 来路一行：标题上方的「回到书家 · 宋」或「返回检索结果」。
 * 没有来路时什么都不渲染，外部直达链接因此看不到编造的返回路径。
 */

import { LocalLink } from "./LocalLink";
import { useLocale } from "../i18n/use-locale";
import type { OriginState } from "../lib/origin";
import { ChevronDownIcon } from "./icons";

export function OriginLine({ state, workId }: { state?: OriginState; workId: string }) {
  const { t } = useLocale();
  if (state?.worksList) {
    return (
      <LocalLink
        to={state.worksList}
        state={{ returnWorkId: workId }}
        className="inline-flex min-h-[44px] items-center gap-1 mb-2 font-kai text-note text-accent hover:underline"
      >
        <ChevronDownIcon className="rotate-90" />
        {t.backToResults}
      </LocalLink>
    );
  }
  const origin = state?.origin;
  if (!origin) return null;
  return (
    <p className="m-0 mb-2 font-kai text-note text-ink-3">
      <LocalLink
        to={`/persons/${encodeURIComponent(origin.personId)}`}
        className="text-accent no-underline hover:underline"
      >
        {origin.dynasty ? t.originBackToPersonDynasty(origin.dynasty) : t.originBackToPerson}
        <span className="sr-only"> · {origin.name}</span>
      </LocalLink>
    </p>
  );
}
