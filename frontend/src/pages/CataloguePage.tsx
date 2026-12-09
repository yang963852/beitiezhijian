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

import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { Dynasty, WorkSummary } from "../api/client";
import { prefetchWorks, useDynasties, useWorks } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { useTheme } from "../theme/use-theme";
import { CHRONOLOGY_PARAM_SPEC, useListParams, type ChronologyParams } from "../lib/url-params";
import {
  CHRONOLOGY_WINDOW_RADIUS,
  chronologyWindowQuery,
  windowAroundYear,
  workChronology,
} from "../lib/chronology";
import { numericMarkers, type TimelineWindow } from "../features/chronology/timeline-data";
import { supportsWebgl2 } from "../features/chronology/webgl-support";
import { WorkCard } from "../components/WorkCard";
import { Pagination } from "../components/Pagination";
import { Button, Empty, ErrorNotice, Loading } from "../components/ui";

const PAGE_LIMIT = 100;

// 三维主包只在进入三维模式时加载（T19 F1）；二维列表不 import three。
// 每次进入三维创建新的 lazy 类型，避免 React.lazy 永久缓存失败的 promise；
// 浏览器 ESM 层仍可能缓存失败，用户可重试或刷新页面。
function createTimeline3DView() {
  return lazy(() => import("../features/chronology/Timeline3D"));
}

/** 捕获动态 import / 场景初始化异常，保留二维列表并提供重试。 */
class Timeline3DBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onError: (error: Error) => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    this.props.onError(error);
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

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
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { values, set } = useListParams<ChronologyParams>(CHRONOLOGY_PARAM_SPEC);

  // 视图是临时 UI 状态，不进 URL（T19 §2.3）；筛选/年份仍由 URL 决定。
  const [view, setView] = useState<"list" | "3d">("list");
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [timelineAttempt, setTimelineAttempt] = useState(0);
  const [Timeline3DView, setTimeline3DView] = useState(createTimeline3DView);

  const timelineFailureText =
    timelineError === null
      ? null
      : timelineError === "webgl2"
        ? t.chronology3DWebglUnavailable
        : timelineError === "context-lost"
          ? t.chronology3DContextLost
          : timelineError === "low-fps"
            ? t.chronology3DLowFps
            : t.chronology3DError(timelineError);

  // 进入三维前先做 WebGL2 预检：不通过时不加载 three（T56）。
  const enter3D = () => {
    setTimelineError(null);
    if (!supportsWebgl2()) {
      setTimelineError("webgl2");
      setView("list");
      return;
    }
    // 新 lazy 类型：让一次失败后的重试重新调用 import()。
    setTimeline3DView(() => createTimeline3DView());
    setTimelineAttempt((attempt) => attempt + 1);
    setView("3d");
  };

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

  // 三维需要明确的窗口：年份定位用 ±25 年；选中朝代用朝代的起止年；
  // 未选择或朝代结束年未知时不建窗口，直接提示返回二维入口。
  const selectedDynasty = useMemo(
    () => dynasties.find((entry) => entry.id === dynasty) ?? null,
    [dynasties, dynasty]
  );
  const timelineWindow = useMemo<TimelineWindow | null>(() => {
    if (year !== undefined) {
      const window = windowAroundYear(year);
      return { startYear: window.start, endYear: window.end };
    }
    if (selectedDynasty && selectedDynasty.end_year != null) {
      return {
        startYear: selectedDynasty.start_year,
        endYear: selectedDynasty.end_year,
      };
    }
    return null;
  }, [year, selectedDynasty]);

  const timelineParams = useMemo(
    () =>
      timelineWindow
        ? {
            ...(dynasty ? { dynasty } : {}),
            ...(q ? { q } : {}),
            year_start: timelineWindow.startYear,
            year_end: timelineWindow.endYear,
            page: 1,
            limit: 500,
          }
        : {},
    [dynasty, q, timelineWindow]
  );
  // 只在三维模式且窗口确定时请求；二维列表与它共享同参缓存。
  const timelineQuery = useWorks(timelineParams, {
    enabled: view === "3d" && timelineWindow !== null,
  });
  const timelineItems = useMemo(() => timelineQuery.data?.items ?? [], [timelineQuery.data]);
  const markers = useMemo(
    () => (timelineWindow ? numericMarkers(timelineItems, timelineWindow) : []),
    [timelineItems, timelineWindow]
  );

  // T19 §6 / T56：三维窗口确定后预取前后相邻窗口的数据，仅写缓存。
  // 纹理/标签只属于当前窗口；迟到响应不会覆盖当前查询键。
  useEffect(() => {
    if (view !== "3d" || timelineWindow === null) return;
    const width = timelineWindow.endYear - timelineWindow.startYear;
    if (width <= 0) return;
    const base = {
      ...(dynasty ? { dynasty } : {}),
      ...(q ? { q } : {}),
      page: 1,
      limit: 500,
    };
    const neighbors = [
      {
        start: timelineWindow.startYear - width - 1,
        end: timelineWindow.startYear - 1,
      },
      {
        start: timelineWindow.endYear + 1,
        end: timelineWindow.endYear + width + 1,
      },
    ];
    for (const neighbor of neighbors) {
      void prefetchWorks(queryClient, {
        ...base,
        year_start: neighbor.start,
        year_end: neighbor.end,
      });
    }
  }, [view, timelineWindow, dynasty, q, queryClient]);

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

  // T52：优先按作品 ID（#work-<id>）定位；没有该片段时退回年份相交。
  const hashWorkId = useMemo(() => {
    const match = /^#work-(.+)$/.exec(location.hash);
    return match ? decodeURIComponent(match[1]) : null;
  }, [location.hash]);

  const focusMatch = useMemo(() => {
    if (hashWorkId) {
      const byHash = items.find((work) => work.id === hashWorkId);
      if (byHash) return byHash;
    }
    if (year === undefined) return null;
    return items.find((work) => workContainsYear(work, year)) ?? null;
  }, [items, year, hashWorkId]);

  const focusElementRef = useRef<HTMLLIElement | null>(null);
  const focusedKeyRef = useRef<string | null>(null);
  const focusKey = focusMatch ? `${view}:${focusMatch.id}` : null;

  useEffect(() => {
    // 三维视图不渲染列表行；回到列表时重新定位同一作品。
    if (view !== "list" || !focusMatch) {
      focusedKeyRef.current = null;
      return;
    }
    if (focusedKeyRef.current === focusKey) return;
    const element = focusElementRef.current;
    if (!element) return;
    focusedKeyRef.current = focusKey;
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 滚动到可视区中部，并让键盘焦点落到作品行；sticky 导航不会遮挡。
    element.scrollIntoView?.({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    element.focus({ preventScroll: true });
  }, [focusMatch, focusKey, view]);

  // T10 §9.2：空态回显当前生效条件，不做年份专属文案。
  const activeFilterDetail = [
    year !== undefined ? t.chronologyFilterYear(year) : null,
    dynasty
      ? t.filterChip(
          t.dynastyLabel,
          selectedDynasty ? (locale === "zh" ? selectedDynasty.zh : selectedDynasty.en) : dynasty
        )
      : null,
    q ? t.filterChip(t.searchWorks, q) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  function goToPage(next: number) {
    const target = Math.min(Math.max(next, 1), totalPages);
    set({ page: target <= 1 ? undefined : target }, { history: "push" });
  }

  // T52/T55：三维标签点击前把作品片段写回编年条目（replace），
  // 从详情返回时可重新聚焦同一作品。
  function openWork(workId: string) {
    const hash = `#work-${encodeURIComponent(workId)}`;
    navigate(`/chronology${location.search}${hash}`, { replace: true });
    navigate(`/works/${workId}`);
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
      <div className="flex flex-wrap items-start justify-between gap-3 px-1 mb-4">
        <header>
          <h1 className="font-zh text-[26px] font-semibold tracking-[0.03em] mt-0 mb-1">
            {t.catalogueTitle}
          </h1>
          <p className="font-kai text-sm text-ink-3">{t.catalogueHint}</p>
          {worksQuery.data && (
            <p className="mt-1 font-kai text-xs text-ink-4">{t.chronologyTotal(total)}</p>
          )}
        </header>
        <div
          role="group"
          aria-label={t.chronologyViewModeLabel}
          className="flex gap-1 rounded-sm border border-line-soft bg-surface p-1"
        >
          {(["list", "3d"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={view === mode}
              onClick={() => {
                if (mode === "3d") {
                  enter3D();
                } else {
                  setView("list");
                }
              }}
              className={`min-h-[44px] lg:min-h-[34px] px-3 rounded-sm font-zh text-[13px] transition-colors ${
                view === mode ? "bg-accent text-on-accent" : "text-ink-3 hover:text-accent"
              }`}
            >
              {mode === "list" ? t.chronologyView2D : t.chronologyView3D}
            </button>
          ))}
        </div>
      </div>

      {/* ── 筛选：朝代 + 关键词 ───────────────────────────── */}
      <div className="flex flex-wrap gap-2 py-3 mb-2">
        <select
          value={dynasty}
          onChange={(event) =>
            set({ dynasty: event.target.value || undefined }, { history: "push" })
          }
          aria-label={t.dynastyLabel}
          className="min-h-[44px] lg:min-h-[34px] px-2 rounded-sm border border-line bg-surface text-sm font-zh"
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
          className="flex-1 min-w-0 min-h-[44px] lg:min-h-[34px] px-3 rounded-sm border border-line bg-surface text-sm font-zh"
        />
      </div>

      {/* ── 年份定位提示：year 只定位，清除后回到全部年代 ── */}
      {year !== undefined && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center gap-2 rounded-sm border border-line-soft bg-surface-sunken px-3 py-2 font-kai text-[13px] text-ink-2"
        >
          <span>{t.chronologyYearFocus(year, CHRONOLOGY_WINDOW_RADIUS)}</span>
          {view === "list" && worksQuery.data && items.length > 0 && !focusMatch && (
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

      {timelineFailureText && <ErrorNotice message={timelineFailureText} onRetry={enter3D} />}

      {view === "3d" ? (
        <section aria-label={t.chronologyView3D} className="min-w-0">
          {!timelineWindow ? (
            <Empty
              label={
                year === undefined && selectedDynasty && selectedDynasty.end_year == null
                  ? t.chronology3DOpenEnded
                  : t.chronology3DNoWindow
              }
            />
          ) : (
            <>
              <div className="relative h-[min(70vh,640px)] min-h-[360px] cursor-grab overflow-hidden rounded-sm border border-line-soft bg-surface active:cursor-grabbing">
                <Timeline3DBoundary
                  key={timelineAttempt}
                  fallback={
                    <div className="p-4">
                      <Loading label={t.chronology3DLoading} />
                    </div>
                  }
                  onError={(error) => {
                    setTimelineError(error.message || String(error));
                    setView("list");
                  }}
                >
                  <Suspense
                    fallback={
                      <div className="p-4">
                        <Loading label={t.chronology3DLoading} />
                      </div>
                    }
                  >
                    <Timeline3DView
                      window={timelineWindow}
                      dynasties={dynasties}
                      works={timelineItems}
                      locale={locale}
                      theme={theme}
                      label={t.chronology3DLabel}
                      onSelectWork={openWork}
                      onFailure={(error) => {
                        setTimelineError(error.message || String(error));
                        setView("list");
                      }}
                    />
                  </Suspense>
                </Timeline3DBoundary>
                <span
                  aria-hidden
                  className="pointer-events-none absolute left-2 top-2 font-kai text-xs text-ink-3"
                >
                  {t.chronology3DLate} ↑
                </span>
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-2 left-2 font-kai text-xs text-ink-3"
                >
                  {t.chronology3DEarly} ↓
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-kai text-xs text-ink-3">
                <span>{t.chronology3DWorks(markers.length, timelineItems.length)}</span>
                <span>{t.chronology3DCaption}</span>
                <button
                  type="button"
                  onClick={() => setView("list")}
                  className="min-h-[44px] px-2 text-accent hover:text-accent-strong hover:underline"
                >
                  {t.chronologyBackToList}
                </button>
              </div>
              {timelineQuery.isLoading && <Loading label={t.chronology3DLoading} />}
              {timelineQuery.isError && (
                <ErrorNotice
                  message={String(timelineQuery.error)}
                  onRetry={() => timelineQuery.refetch()}
                />
              )}
              {timelineQuery.data && markers.length === 0 && (
                <Empty label={t.chronology3DNoNumeric} />
              )}
            </>
          )}
        </section>
      ) : (
        <>
          {worksQuery.isLoading && <Loading />}

          {worksQuery.data && items.length === 0 && page > 1 && total > 0 && (
            <div role="status" className="py-3">
              <p className="m-0 font-kai text-[13px] text-ink-3">{t.emptyPage}</p>
              <Button variant="quiet" className="mt-2" onClick={() => goToPage(1)}>
                {t.backToFirstPage}
              </Button>
            </div>
          )}

          {worksQuery.data && items.length === 0 && !(page > 1 && total > 0) && (
            <Empty label={t.noWorks} detail={activeFilterDetail || undefined} />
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
                        {t.chronologyPageCount(works.length + pending.length)}
                      </span>
                    </h2>

                    {works.length > 0 && (
                      <ol className="list-none p-0 m-0">
                        {works.map((work) => {
                          const isFocus = focusMatch?.id === work.id;
                          return (
                            <li
                              key={work.id}
                              id={`work-${work.id}`}
                              ref={isFocus ? focusElementRef : undefined}
                              tabIndex={isFocus ? -1 : undefined}
                              aria-current={isFocus ? "location" : undefined}
                              className={
                                isFocus
                                  ? "scroll-mt-24 rounded-sm bg-accent-wash/60"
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
                            <li key={work.id} id={`work-${work.id}`}>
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
        </>
      )}
    </div>
  );
}
