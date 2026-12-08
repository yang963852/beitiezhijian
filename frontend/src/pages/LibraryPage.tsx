/**
 * 笔记：按时代编次浏览历代书家。
 *
 * 布局与编年一致：桌面多栏、移动单列；每朝代一个区段，
 * 书家行显示姓名与别号，点击进入书家详情。
 * 书家详情内的作品目录链接到作品页。
 *
 * 数据流：useDynasties() + usePeople() → 按朝代分组 → 渲染。
 */

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useDynasties, usePeople } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { Empty, ErrorNotice, Loading } from "../components/ui";

export function LibraryPage() {
  const { t, locale } = useLocale();
  const dynastiesQuery = useDynasties();
  const peopleQuery = usePeople();

  /** 朝代 → 书家列表，按朝代 sort_order 排列 */
  const grouped = useMemo(() => {
    const people = peopleQuery.data ?? [];
    const byDynasty = new Map<string, typeof people>();
    for (const p of people) {
      const key = p.dynasty_id ?? "__undated__";
      const list = byDynasty.get(key);
      if (list) list.push(p);
      else byDynasty.set(key, [p]);
    }
    const order = new Map<string, number>();
    for (const d of dynastiesQuery.data ?? []) order.set(d.id, d.sort_order);
    const dated = (dynastiesQuery.data ?? [])
      .filter((d) => byDynasty.has(d.id))
      .map((d) => ({ dynasty: d, people: byDynasty.get(d.id)! }));
    const undated = byDynasty.get("__undated__");
    return {
      groups: [...dated].sort(
        (a, b) => (order.get(a.dynasty.id) ?? 0) - (order.get(b.dynasty.id) ?? 0)
      ),
      undated: undated ?? [],
    };
  }, [dynastiesQuery.data, peopleQuery.data]);

  if (dynastiesQuery.isError) {
    return (
      <ErrorNotice
        message={String(dynastiesQuery.error)}
        onRetry={() => dynastiesQuery.refetch()}
      />
    );
  }
  if (peopleQuery.isError) {
    return (
      <ErrorNotice message={String(peopleQuery.error)} onRetry={() => peopleQuery.refetch()} />
    );
  }

  const total = (peopleQuery.data ?? []).length;

  return (
    <div className="max-w-[920px] mx-auto">
      <header className="px-1 mb-4">
        <h1 className="font-zh text-[26px] font-semibold tracking-[0.03em] mt-0 mb-1">
          {t.notesTitle}
        </h1>
        <p className="font-kai text-sm text-ink-3">{t.notesHint}</p>
      </header>

      {peopleQuery.isLoading || dynastiesQuery.isLoading ? <Loading /> : null}

      {total === 0 && !peopleQuery.isLoading && <Empty label={t.noPeople} />}

      {total > 0 && (
        <nav className="grid gap-6" aria-label={t.notesTitle}>
          {grouped.groups.map(({ dynasty, people }) => (
            <section key={dynasty.id}>
              <h2 className="font-zh text-lg font-semibold tracking-[0.1em] text-accent mb-2 pb-1.5 border-b-2 border-line">
                {locale === "zh" ? dynasty.zh : dynasty.en}
                <span className="ml-2 align-middle text-xs font-kai text-ink-4 border-0 bg-transparent">
                  {people.length} {t.peopleCountLabel}
                </span>
              </h2>
              <ul className="list-none p-0 m-0 grid gap-1">
                {people.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`/person/${p.id}`}
                      className="block py-[9px] px-1 border-b border-line-soft last:border-b-0 hover:bg-surface-hover rounded-sm transition-colors"
                    >
                      <span
                        lang="zh-Hans"
                        className="font-zh font-medium text-[15px] text-ink leading-[1.5] block"
                      >
                        {p.title_zh}
                      </span>
                      {p.aliases.length > 0 && (
                        <span className="block mt-0.5 font-kai text-xs text-ink-3">
                          {p.aliases.join(" · ")}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {grouped.undated.length > 0 && (
            <section>
              <h2 className="font-zh text-lg font-semibold tracking-[0.1em] text-accent mb-2 pb-1.5 border-b-2 border-line">
                {locale === "zh" ? "时代待考" : "Period uncertain"}
              </h2>
              <ul className="list-none p-0 m-0 grid gap-1">
                {grouped.undated.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`/person/${p.id}`}
                      className="block py-[9px] px-1 border-b border-line-soft last:border-b-0 hover:bg-surface-hover rounded-sm transition-colors"
                    >
                      <span
                        lang="zh-Hans"
                        className="font-zh font-medium text-[15px] text-ink leading-[1.5] block"
                      >
                        {p.title_zh}
                      </span>
                      {p.aliases.length > 0 && (
                        <span className="block mt-0.5 font-kai text-xs text-ink-3">
                          {p.aliases.join(" · ")}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </nav>
      )}
    </div>
  );
}
