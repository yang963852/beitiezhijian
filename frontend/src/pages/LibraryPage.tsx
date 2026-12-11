/**
 * 书家图录（T59）：按时代编次浏览历代书家。
 *
 * 数据流：URL 参数 q / dynasty / scope / page → usePeople（默认 calligrapher）
 *         → PersonSummary（含 works_preview）→ 按朝代分组 → PersonCard。
 *
 * 服务端已按“朝代 sort_order → 中文名 → ID”排序；本页只按返回顺序分组，
 * 不重新排序。URL 是筛选的唯一来源，文本输入首键 push、其后 replace，
 * 明确选择与翻页 push（T10 §4）。
 */

import { useMemo, useRef } from "react";
import { useDynasties, usePeople } from "../api/queries";
import type { PersonSummary } from "../api/client";
import { useLocale } from "../i18n/use-locale";
import { PERSONS_PARAM_SPEC, useListParams, type PersonsParams } from "../lib/url-params";
import { PersonCard } from "../components/PersonCard";
import { Pagination } from "../components/Pagination";
import { Button, Empty, ErrorNotice, ListSkeleton, Select, TextInput } from "../components/ui";

const PAGE_LIMIT = 100;

interface PersonGroup {
  key: string;
  dynastyName: string | null;
  people: PersonSummary[];
}

export function LibraryPage() {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<PersonsParams>(PERSONS_PARAM_SPEC);

  const q = values.q ?? "";
  const dynasty = values.dynasty ?? "";
  // T59 默认书家图录；显式 ?scope=all 保留 T16 的全人物查询契约。
  const scope = values.scope ?? "calligrapher";
  const page = values.page ?? 1;

  // 文本编辑会话：首键 push 一个返回点，其后逐键 replace。
  const editPushed = useRef(false);

  const params = useMemo(() => {
    const out: Record<string, string | number> = {
      scope,
      page,
      limit: PAGE_LIMIT,
    };
    if (q) out.q = q;
    if (dynasty) out.dynasty = dynasty;
    return out;
  }, [q, dynasty, scope, page]);

  const dynastiesQuery = useDynasties();
  const peopleQuery = usePeople(params);

  const data = peopleQuery.data;
  const total = data?.total ?? 0;
  const totalPages = data?.paged ? Math.max(1, Math.ceil(total / PAGE_LIMIT)) : 1;

  /** 按服务端顺序分组；未知朝代统一放入末尾“时代待考”。 */
  const groups = useMemo<PersonGroup[]>(() => {
    const items = data?.items ?? [];
    const dynastyNames = new Map(
      (dynastiesQuery.data ?? []).map((d) => [d.id, locale === "zh" ? d.zh : d.en])
    );
    const order: string[] = [];
    const byDynasty = new Map<string, PersonSummary[]>();
    for (const person of items) {
      const key = person.dynasty_id ?? "__undated__";
      const list = byDynasty.get(key);
      if (list) {
        list.push(person);
      } else {
        byDynasty.set(key, [person]);
        order.push(key);
      }
    }
    // 服务端已把无朝代人物排在最后；这里再兜底一次，避免分页/缓存顺序
    // 异常时“时代待考”组跑到有朝代的组前面。
    const orderedKeys = [
      ...order.filter((key) => key !== "__undated__"),
      ...(byDynasty.has("__undated__") ? ["__undated__"] : []),
    ];
    return orderedKeys.map((key) => ({
      key,
      dynastyName: key === "__undated__" ? null : (dynastyNames.get(key) ?? null),
      people: byDynasty.get(key) ?? [],
    }));
  }, [data, dynastiesQuery.data, locale]);

  function goToPage(next: number) {
    const target = Math.min(Math.max(next, 1), totalPages);
    // 第一页是默认值，URL 中省略 page。
    set({ page: target <= 1 ? undefined : target }, { history: "push" });
  }

  return (
    <div className="page">
      <header className="mb-[var(--stack-4)]">
        <h1 className="font-zh text-heading font-semibold tracking-[0.03em] mt-0 mb-1">
          {t.personsTitle}
        </h1>
        <p className="font-kai text-body text-ink-3 mb-1">{t.personsHint}</p>
        {data && (
          <p className="font-kai text-caption text-ink-4 mt-0">
            {scope === "all" ? t.personsTotalAll(total) : t.personsTotal(total)}
          </p>
        )}
      </header>

      {/* ── 朝代筛选 + 姓名检索（正文栏） ─────────────────── */}
      <div className="lanes">
        <div className="flex flex-wrap gap-2 py-3 mb-2">
          <Select
            value={dynasty}
            onChange={(event) =>
              set({ dynasty: event.target.value || undefined }, { history: "push" })
            }
            aria-label={t.dynastyLabel}
          >
            <option value="">{t.dynastyAll}</option>
            {dynastiesQuery.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {locale === "zh" ? d.zh : d.en}
              </option>
            ))}
          </Select>
          <TextInput
            value={q}
            onChange={(event) => {
              const next = event.target.value || undefined;
              if (!editPushed.current) {
                editPushed.current = true;
                set({ q: next }, { history: "push" });
              } else {
                set({ q: next });
              }
            }}
            onFocus={() => {
              editPushed.current = false;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.currentTarget.blur();
              }
            }}
            placeholder={t.searchPersons}
            aria-label={t.searchPersons}
            className="flex-1"
          />
        </div>

        {peopleQuery.isLoading && <ListSkeleton rows={8} />}
        {peopleQuery.isError && (
          <ErrorNotice message={String(peopleQuery.error)} onRetry={() => peopleQuery.refetch()} />
        )}
        {dynastiesQuery.isError && (
          <ErrorNotice
            message={String(dynastiesQuery.error)}
            onRetry={() => dynastiesQuery.refetch()}
          />
        )}
        {data && groups.length === 0 && page > 1 && total > 0 && (
          <div role="status" className="py-3">
            <p className="m-0 font-kai text-note text-ink-3">{t.emptyPage}</p>
            <Button variant="quiet" className="mt-2" onClick={() => set({ page: undefined })}>
              {t.backToFirstPage}
            </Button>
          </div>
        )}
        {!peopleQuery.isLoading && !peopleQuery.isError && total === 0 && (
          <Empty label={t.noPeople} />
        )}
      </div>

      {groups.length > 0 && (
        <nav className="grid gap-6" aria-label={t.personsTitle}>
          {groups.map((group) => (
            <section key={group.key} className="lanes">
              <h2 className="lane-label font-zh text-lg font-semibold tracking-[0.1em] text-accent mb-2 pb-1.5 border-b-2 border-line">
                {group.key === "__undated__"
                  ? t.periodUnknownLabel
                  : (group.dynastyName ??
                    (dynastiesQuery.isLoading ? t.loading : t.dynastyNameUnavailable))}
              </h2>
              <ul className="list-none p-0 m-0">
                {group.people.map((person) => (
                  <li key={person.id}>
                    <PersonCard person={person} locale={locale} showDynasty={false} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
      )}

      {data?.paged && (
        <div className="lanes">
          <Pagination page={page} totalPages={totalPages} onChange={goToPage} />
        </div>
      )}
    </div>
  );
}
