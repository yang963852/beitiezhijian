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
import { StarAtlas, type PersonGroup } from "../features/stars/StarAtlas";
import { PersonCard } from "../components/PersonCard";
import { Pagination } from "../components/Pagination";
import {
  Button,
  Empty,
  ErrorNotice,
  CollectionHeading,
  ListSkeleton,
  Select,
  SearchInput,
} from "../components/ui";

const PAGE_LIMIT = 100;

export function LibraryPage() {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<PersonsParams>(PERSONS_PARAM_SPEC);

  const q = values.q ?? "";
  const dynasty = values.dynasty ?? "";
  // T59 默认书家图录；显式 ?scope=all 保留 T16 的全人物查询契约。
  const scope = values.scope ?? "calligrapher";
  const stars = values.view === "stars" && scope === "calligrapher";
  const page = stars ? 1 : (values.page ?? 1);

  // 文本编辑会话：首键 push 一个返回点，其后逐键 replace。
  const editPushed = useRef(false);

  const params = useMemo<Record<string, string | number>>(() => {
    // 星图须能沿跨朝关系跳转。省略 page 和 limit 读取完整书家集合，
    // 仅切换星系时复用它，不为每一颗星单独发请求。
    if (stars) return { scope, ...(q ? { q } : {}) };
    const out: Record<string, string | number> = {
      scope,
      page,
      limit: PAGE_LIMIT,
    };
    if (q) out.q = q;
    if (dynasty) out.dynasty = dynasty;
    return out;
  }, [q, dynasty, scope, page, stars]);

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

  const group = groups.find((item) => item.key === dynasty);
  const count = stars && dynasty ? (group?.people.length ?? 0) : total;
  function goToPage(next: number) {
    const target = Math.min(Math.max(next, 1), totalPages);
    // 第一页是默认值，URL 中省略 page。
    set({ page: target <= 1 ? undefined : target }, { history: "push" });
  }

  return (
    <div className="page">
      <CollectionHeading
        title={t.personsTitle}
        hint={stars ? t.starHint : t.personsHint}
        count={
          data ? (scope === "all" ? t.personsTotalAll(total) : t.personsTotal(count)) : undefined
        }
      />

      {/* ── 朝代筛选 + 姓名检索（正文栏） ─────────────────── */}
      <div className="chronology-tools">
        <div className="collection-search">
          <Select
            value={dynasty}
            onChange={(event) =>
              set(
                { dynasty: event.target.value || undefined, star: undefined },
                { history: "push" }
              )
            }
            aria-label={t.dynastyLabel}
          >
            <option value="">{t.dynastyAll}</option>
            {dynastiesQuery.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {locale === "zh" ? d.zh : d.en}
              </option>
            ))}
            {stars && groups.some((item) => item.key === "__undated__") && (
              <option value="__undated__">{t.periodUnknownLabel}</option>
            )}
          </Select>
          <SearchInput
            value={q}
            onChange={(event) => {
              const next = event.target.value || undefined;
              if (!editPushed.current) {
                editPushed.current = true;
                set({ q: next, star: undefined }, { history: "push" });
              } else {
                set({ q: next, star: undefined });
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
          />
        </div>

        {scope === "calligrapher" && (
          <div role="group" className="chronology-mode" aria-label={t.personView}>
            <button
              className="font-zh text-note"
              type="button"
              aria-pressed={!stars}
              onClick={() =>
                stars &&
                set(
                  {
                    view: undefined,
                    star: undefined,
                    dynasty: dynasty === "__undated__" ? undefined : values.dynasty,
                  },
                  { history: "push" }
                )
              }
            >
              {t.personList}
            </button>
            <button
              className="font-zh text-note"
              type="button"
              aria-pressed={stars}
              onClick={() => !stars && set({ view: "stars", star: undefined }, { history: "push" })}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M4 16 10 5l9 5-4 9Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <circle cx="4" cy="16" r="2.6" />
                <circle cx="10" cy="5" r="3" />
                <circle cx="19" cy="10" r="2.4" />
                <circle cx="15" cy="19" r="2" />
              </svg>
              {t.starMap}
            </button>
          </div>
        )}
      </div>

      <div className="lanes">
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
        {!peopleQuery.isLoading && !peopleQuery.isError && count === 0 && (
          <Empty label={t.noPeople} />
        )}
      </div>

      {stars && count > 0 && (
        <StarAtlas
          groups={groups}
          group={group}
          selectedId={values.star}
          searching={Boolean(q)}
          onExplore={(next, star, clearSearch) =>
            set(
              {
                dynasty: next,
                star,
                ...(clearSearch ? { q: undefined } : {}),
              },
              { history: "push" }
            )
          }
        />
      )}
      {!stars && groups.length > 0 && (
        <nav className="grid gap-6" aria-label={t.personsTitle}>
          {groups.map((group) => (
            <section key={group.key} className="lanes">
              <h2 className="lane-label self-start font-zh text-lg font-semibold tracking-[0.1em] text-accent mb-2 pb-1.5 border-b-2 border-line">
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

      {!stars && data?.paged && (
        <div className="lanes">
          <Pagination page={page} totalPages={totalPages} onChange={goToPage} />
        </div>
      )}
    </div>
  );
}
