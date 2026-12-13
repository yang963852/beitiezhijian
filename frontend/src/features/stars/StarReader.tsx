import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import type { PersonSummary } from "../../api/client";
import { usePeople, usePersonRelations } from "../../api/queries";
import { PersonCard } from "../../components/PersonCard";
import { useLocale } from "../../i18n/use-locale";
import { isSafeSourceUrl } from "../../lib/url-safety";

interface Props {
  person: PersonSummary;
  onVisit: (person: PersonSummary) => void;
  onClose: () => void;
}

export function StarReader({ person, onVisit, onClose }: Props) {
  const { t, locale } = useLocale();
  const { search } = useLocation();
  // 搜索会缩小图上的范围，关系另一端仍从完整图录索引。常规浏览复用同一个查询。
  const people = usePeople({ scope: "calligrapher" });
  const relations = usePersonRelations();
  const panel = useRef<HTMLElement>(null);
  const byId = new Map(people.data?.items.map((item) => [item.id, item]));
  const connected = (relations.data ?? []).flatMap((rel) => {
    const otherId =
      rel.from_id === person.id ? rel.to_id : rel.to_id === person.id ? rel.from_id : undefined;
    const other = otherId && byId.get(otherId);
    return other ? [{ rel, other }] : [];
  });
  useEffect(() => {
    const reader = panel.current;
    if (reader && window.innerWidth <= 900) {
      reader.scrollIntoView?.({ block: "start" });
    }
  }, []);
  return (
    <aside className="star-reader" ref={panel} aria-label={person.title_zh}>
      <header>
        <Link
          to={"/persons/" + person.id}
          state={{ starSearch: search }}
          className="text-accent-strong font-kai"
        >
          {t.starProfile} →
        </Link>
        <button
          type="button"
          onClick={() => {
            const selected = panel.current?.parentElement?.querySelector<HTMLButtonElement>(
              ".planet[aria-pressed=true]"
            );
            selected?.focus({ preventScroll: true });
            selected?.scrollIntoView?.({ block: "center" });
            onClose();
          }}
          aria-label={t.starClose}
        >
          ×
        </button>
      </header>
      <PersonCard person={person} locale={locale} showDynasty={false} starSearch={search} />
      <h3 className="font-zh">{t.starLinks}</h3>
      {people.isError || relations.isError ? (
        <button onClick={() => (people.isError ? people.refetch() : relations.refetch())}>
          {t.starFailed} · {t.retry}
        </button>
      ) : people.isLoading || relations.isLoading ? (
        <p>{t.loading}</p>
      ) : !connected.length ? (
        <p>{t.starNone}</p>
      ) : (
        <ul>
          {connected.map(({ rel, other }) => {
            const text =
              (locale === "zh" ? rel.label_zh : rel.label_en) ?? rel.label_zh ?? t.starUnknown;
            return (
              <li key={rel.from_id + "-" + rel.to_id + "-" + rel.type}>
                <button type="button" className="text-accent-strong" onClick={() => onVisit(other)}>
                  {locale === "en" && other.title_en ? other.title_en : other.title_zh} →
                </button>
                {rel.state === "draft" && <small className="text-draft">{t.draftLabel}</small>}
                <p className="font-kai">{text}</p>
                {rel.sources.map((source) => (
                  <div className="star-citation" key={source.id}>
                    {t.starSource}
                    {t.labelSeparator}
                    {source.url && isSafeSourceUrl(source.url) ? (
                      <a href={source.url} target="_blank" rel="noopener noreferrer">
                        {source.title} ↗
                      </a>
                    ) : (
                      source.title
                    )}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
