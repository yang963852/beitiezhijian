/**
 * 来路一行（§02 从人读到帖）：标题上方的「回到书家 · 宋」。
 * 没有来路时什么都不渲染，外部直达链接因此看不到编造的返回路径。
 */

import { Link } from "react-router-dom";
import { useLocale } from "../i18n/use-locale";
import type { PersonOrigin } from "../lib/origin";

export function OriginLine({ origin }: { origin: PersonOrigin | null }) {
  const { t } = useLocale();
  if (!origin) return null;
  return (
    <p className="m-0 mb-2 font-kai text-note text-ink-3">
      <Link
        to={`/persons/${encodeURIComponent(origin.personId)}`}
        className="text-accent no-underline hover:underline"
      >
        {origin.dynasty ? t.originBackToPersonDynasty(origin.dynasty) : t.originBackToPerson}
        <span className="sr-only"> · {origin.name}</span>
      </Link>
    </p>
  );
}
