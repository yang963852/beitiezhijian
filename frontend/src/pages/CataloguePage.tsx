/**
 * 编年目录（T51）：不依赖 WebGL 的完整二维浏览。
 *
 * 数据全部由服务端按 T15 稳定排序并分页；页面只负责：
 * - 把 URL 的筛选（dynasty/q/year/page）同步为请求参数；
 * - 把 year 定位换算成 T50 的年份窗口（±25 年，内部参数，不写 URL）；
 * - 按朝代分组（服务端已排好序，不在前端重排）；
 * - 每个朝代内把数值年代作品与「待考/仅朝代」分开显示；
 * - 复用 WorkCard 与共享 Pagination，不再用 surviving_object_count 断言原石。
 */

import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import type { Dynasty, WorkSummary } from "../api/client";
import { useDynasties, useWorks } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { CHRONOLOGY_PARAM_SPEC, useListParams, type ChronologyParams } from "../lib/url-params";
import { CHRONOLOGY_WINDOW_RADIUS, chronologyWindowQuery, workChronology } from "../lib/chronology";
import { WorkCard } from "../components/WorkCard";
import { Pagination } from "../components/Pagination";
import { Empty, ErrorNotice, Loading } from "../components/ui";

const PAGE_LIMIT = 100;

interface DynastyGroup {
  dynasty: Dynasty;
  works: WorkSummary[];
  pending: WorkSummary[];
}

/** 未知朝代 ID 的展示回退：不隐藏作品，也不臆造名称。 */
function dynastyFallback(id: string): Dynasty {
  return { id, zh: id, en: id, start_year: 0, end_year: null, sort_order: 0 };
}

/** 作品的可比区间是否包含目标年份（闭区间；区间作品保留跨度）。 */
function workContainsYear(work: WorkSummary, year: number): boolean {
  const info = workChronology(work);
  if (info.kind === "certain" || info.kind === "approximate") {
    return info.anchorYear === year;
  }
  if (info.kind === "range") {
    return (
      (info.startYear === null || info.startYear <= year) &&
      (info.endYear === null || info.endYear >= year)
    );
  }
  return false;
}

export function CataloguePage() {
  const { t, locale } = useLocale();
  const { values, set } = useListParams<ChronologyParams>(CHRONOLOGY_PARAM_SPEC);

  const year = values.year;
  const dynasty = values.dynasty ?? "";
  const q = values.q ?? "";
  const page = values.page ?? 1;

  // 年份定位窗口通常远小于 100 件；用 500 上限保证目标作品在本页可定位，
  // 超过 500 件的窗口仍可翻页（T15 分页上限）。
  const limit = year !== undefined ? 500 : PAGE_LIMIT;

  // 文本编辑会话：首键 push 返回点，其后逐键 replace（与作品页一致）。
  const editPushed = useRef(false);

  const windowParams = useMemo(() => chronologyWindowQuery(year), [year]);
  const params = useMemo(
    () => ({
      ...(dynasty ? { dynasty } : {}),
      ...(q ? { q } : {}),
      ...windowParams,
      page,
      limit,
    }),
    [dynasty, q, windowParams, page, limit]
  );

  const dynastiesQuery = useDynasties();
  const worksQuery = useWorks(params);

  const dynasties = useMemo(() => dynastiesQuery.data ?? [], [dynastiesQuery.data]);
  const items = useMemo(() => worksQuery.data?.items ?? [], [worksQuery.data]);
  const total = worksQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  // 服务端排序已保证同一朝代的作品连续；只做分组与待考拆分，不重排。
  const groups = useMemo<DynastyGroup[]>(() => {
    const byId = new Map(dynasties.map((entry) => [entry.id, entry]));
    const result: DynastyGroup[] = [];
    for (const work of items) {
      let group = result[result.length - 1];
      if (!group || group.dynasty.id !== work.dynasty_id) {
        group = {
          dynasty: byId.get(work.dynasty_id) ?? dynastyFallback(work.dynasty_id),
          works: [],
          pending: [],
        };
        result.push(group);
      }
      const info = workChronology(work);
      if (info.numeric) group.works.push(work);
      else group.pending.push(work);
    }
    return result;
  }, [items, dynasties]);

  // T52：等数据就绪后定位到目标年份；区间作品按区间相交命中。
  const focusMatch = useMemo(() => {
    if (year === undefined) return null;
    return items.find((work) => workContainsYear(work, year)) ?? null;
  }, [items, year]);

  const focusElementRef = useRef<HTMLLIElement | null>(null);
  const focusedWorkRef = useRef<string | null>(null);

  useEffect(() => {
    if (!focusMatch) {
      focusedWorkRef.current = null;
      return;
    }
    if (focusedWorkRef.current === focusMatch.id) return;
    focusedWorkRef.current = focusMatch.id;
    const element = focusElementRef.current;
    if (!element) return;
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 滚动到可视区中部，并让键盘焦点落到作品行；sticky 导航不会遮挡。
    element.scrollIntoView?.({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    element.focus({ preventScroll: true });
  }, [focusMatch]);

  function goToPage(next: number) {
    const target = Math.min(Math.max(next, 1), totalPages);
    set({ page: target <= 1 ? undefined : target }, { history: "push" });
  }

  if (dynastiesQuery.isError) {
    return (
      <ErrorNotice
        message={String(dynastiesQuery.error)}
        onRetry={() => dynastiesQuery.refetch()}
      />
    );
  }
  if (worksQuery.isError) {
    return <ErrorNotice message={String(worksQuery.error)} onRetry={() => worksQuery.refetch()} />;
  }

  return (
    <div className="max-w-[1720px] mx-auto">
      <header className="px-1 mb-4">
        <h1 className="font-zh text-[26px] font-semibold tracking-[0.03em] mt-0 mb-1">
          {t.catalogueTitle}
        </h1>
        <p className="font-kai text-sm text-ink-3">{t.catalogueHint}</p>
        {worksQuery.data && (
          <p className="mt-1 font-kai text-xs text-ink-4">{t.chronologyTotal(total)}</p>
        )}
      </header>

      {/* ── 筛选：朝代 + 关键词 ───────────────────────────── */}
      <div className="flex flex-wrap gap-2 py-3 mb-2">
        <select
          value={dynasty}
          onChange={(event) =>
            set({ dynasty: event.target.value || undefined }, { history: "push" })
          }
          aria-label={t.dynastyLabel}
          className="h-[34px] px-2 rounded-sm border border-line bg-surface text-sm font-zh"
        >
          <option value="">{t.dynastyAll}</option>
          {dynasties.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {locale === "zh" ? entry.zh : entry.en}
            </option>
          ))}
        </select>
        <input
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
            // 中文输入法用 Enter 确认候选，不应在组合态中失焦。
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.currentTarget.blur();
            }
          }}
          placeholder={t.chronologySearch}
          aria-label={t.chronologySearch}
          className="flex-1 min-w-0 h-[34px] px-3 rounded-sm border border-line bg-surface text-sm font-zh"
        />
      </div>

      {/* ── 年份定位提示：year 只定位，清除后回到全部年代 ── */}
      {year !== undefined && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center gap-2 rounded-sm border border-line-soft bg-surface-sunken px-3 py-2 font-kai text-[13px] text-ink-2"
        >
          <span>{t.chronologyYearFocus(year, CHRONOLOGY_WINDOW_RADIUS)}</span>
          {worksQuery.data && items.length > 0 && !focusMatch && (
            <span className="text-ink-3">{t.chronologyYearNotOnPage(year)}</span>
          )}
          <button
            type="button"
            onClick={() => set({ year: undefined }, { history: "push" })}
            className="min-h-[44px] px-2 text-accent hover:text-accent-strong hover:underline"
          >
            {t.chronologyClearYear}
          </button>
        </div>
      )}

      {worksQuery.isLoading && <Loading />}

      {worksQuery.data && items.length === 0 && (
        <Empty label={year !== undefined ? t.chronologyEmptyWindow : t.noWorks} />
      )}

      {groups.length > 0 && (
        <>
          {/* 朝代标尺：只列出当前页实际出现的朝代，点击跳到该区段。 */}
          <nav
            aria-label={t.dynastyLabel}
            className="glass hidden lg:flex sticky top-[68px] z-30 items-center gap-1 overflow-x-auto py-2 mb-3 border-y border-line"
          >
            {groups.map(({ dynasty: entry }) => (
              <a
                key={entry.id}
                href={`#chronology-${entry.id}`}
                className="shrink-0 px-3 py-1 font-zh text-[13px] text-ink-3 border border-line-soft rounded-sm bg-surface no-underline hover:text-accent"
              >
                {locale === "zh" ? entry.zh : entry.en}
              </a>
            ))}
          </nav>

          <div className="grid gap-6">
            {groups.map(({ dynasty: entry, works, pending }) => (
              <section
                key={entry.id}
                id={`chronology-${entry.id}`}
                role="group"
                aria-label={locale === "zh" ? entry.zh : entry.en}
                className="min-w-0 scroll-mt-24"
              >
                <h2 className="font-zh text-lg font-semibold tracking-[0.1em] text-accent mb-1 pb-1.5 border-b-2 border-line">
                  {locale === "zh" ? entry.zh : entry.en}
                  <span className="ml-2 align-middle text-xs font-kai text-ink-4">
                    {works.length + pending.length} {t.dynastyCountLabel}
                  </span>
                </h2>

                {works.length > 0 && (
                  <ol className="list-none p-0 m-0">
                    {works.map((work) => {
                      const isFocus = focusMatch?.id === work.id;
                      return (
                        <li
                          key={work.id}
                          ref={isFocus ? focusElementRef : undefined}
                          tabIndex={isFocus ? -1 : undefined}
                          aria-current={isFocus ? "location" : undefined}
                          className={
                            isFocus
                              ? "scroll-mt-24 rounded-sm bg-accent-wash/60 focus:outline-none"
                              : "scroll-mt-24"
                          }
                        >
                          <WorkCard work={work} locale={locale} showDate />
                        </li>
                      );
                    })}
                  </ol>
                )}

                {pending.length > 0 && (
                  <div className="mt-2">
                    <h3 className="m-0 mb-1 font-kai text-[12.5px] tracking-[0.04em] text-ink-3">
                      {t.chronologyPendingLabel}
                    </h3>
                    <ol className="list-none p-0 m-0">
                      {pending.map((work) => (
                        <li key={work.id}>
                          <WorkCard work={work} locale={locale} showDate />
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>
            ))}
          </div>

          <Pagination page={page} totalPages={totalPages} onChange={goToPage} />

          <p className="mt-6 text-center font-kai text-xs text-ink-4">
            <Link to="/works" className="text-accent no-underline hover:underline">
              {t.navWorks}
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
