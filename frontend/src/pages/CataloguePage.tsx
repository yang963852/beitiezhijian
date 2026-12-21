/**
 * 编年目录（T51）：不依赖 WebGL 的完整二维浏览。
 *
 * 数据全部由服务端按 T15 稳定排序并分页；页面只负责：
 * - 把 URL 的筛选（dynasty/q/year）同步为请求参数；
 * - 把 year 定位换算成 T50 的年份窗口（±25 年，内部参数，不写 URL）；
 * - 按朝代分组（服务端已排好序，不在前端重排）；
 * - 每个朝代内把数值年代作品与「待考/仅朝代」分开显示；
 * - 自动接续读取后续批次，让朝代索引覆盖全部结果。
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

import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { LocalLink } from "../components/LocalLink";
import { localePath } from "../lib/paths";
import type { Dynasty, WorkSummary } from "../api/client";
import { useChronologyWorks, useDynasties } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { useTheme } from "../theme/use-theme";
import { CHRONOLOGY_PARAM_SPEC, useListParams, type ChronologyParams } from "../lib/url-params";
import { CHRONOLOGY_WINDOW_RADIUS, chronologyWindowQuery, workChronology } from "../lib/chronology";
import { formatAxisYear, type TreePosition } from "../features/chronology/timeline-data";
import { supportsWebgl2 } from "../features/chronology/webgl-support";
import { WorkCard } from "../components/WorkCard";
import {
  Empty,
  ErrorNotice,
  ListSkeleton,
  Loading,
  Select,
  CollectionHeading,
  SearchInput,
} from "../components/ui";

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

/** 按已加载的朝代区段建立索引，朝代筛选仍由全量下拉框负责。 */
function DynastyIndex({ groups }: { groups: DynastyGroup[] }) {
  const { t, locale } = useLocale();
  const { search, hash, key } = useLocation();
  const navigation = useNavigationType();
  const bar = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; x: number; left: number } | null>(null);
  const positionedKey = useRef<string | null>(null);
  const [current, setCurrent] = useState(groups[0].dynasty.id);

  useEffect(() => {
    const nav = bar.current;
    if (!nav) return;
    const sections = groups.map(({ dynasty }) => ({
      id: dynasty.id,
      element: document.getElementById(`chronology-${dynasty.id}`),
    }));
    // 列表异步到达时补做片段定位。历史后退若已恢复阅读位置，不再拉回段首。
    const destination = sections.find(({ element }) => element && hash === "#" + element.id);
    const target = destination?.element;
    // 续载会更新分组，已经定位过的链接不能再次拉回段首。
    if (target && positionedKey.current !== key && !(navigation === "POP" && window.scrollY > 0)) {
      positionedKey.current = key;
      target.scrollIntoView?.({ block: "start" });
      target.focus({ preventScroll: true });
    }

    const update = () => {
      const barBottom = nav.getBoundingClientRect().bottom;
      // 结果不足一屏或页面已到底时，目标段落可能无法贴到标尺下方。
      // 此时尊重读者选中的可见标题，继续向上滚动后恢复按位置判断。
      const atEnd =
        Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
      if (atEnd && destination && target && target.getBoundingClientRect().top >= barBottom - 1) {
        setCurrent(destination.id);
        return;
      }
      const threshold = barBottom + 32;
      let visible = sections[0];
      for (const section of sections) {
        if (!section.element || section.element.getBoundingClientRect().top > threshold) break;
        visible = section;
      }
      // 末段很短时，页面可能已到底，段首仍够不到吸顶标尺。
      setCurrent(atEnd && window.scrollY > 0 ? sections[sections.length - 1].id : visible.id);
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [groups, hash, key, navigation]);

  useEffect(() => {
    const nav = bar.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!nav || !link) return;
    // 仅移动标尺自身，避免 scrollIntoView 抢走正文的纵向滚动。
    if (
      link.offsetLeft < nav.scrollLeft ||
      link.offsetLeft + link.offsetWidth > nav.scrollLeft + nav.clientWidth
    ) {
      nav.scrollLeft = link.offsetLeft + (link.offsetWidth - nav.clientWidth) / 2;
    }
  }, [current, locale]);

  return (
    <nav
      ref={bar}
      aria-label={t.chronologyIndex}
      className="dynasty-index glass"
      onPointerDown={(event) => {
        // 触屏沿用浏览器原生惯性滚动。鼠标越过拖动阈值才捕获，保留普通点击。
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        drag.current = {
          id: event.pointerId,
          x: event.clientX,
          left: event.currentTarget.scrollLeft,
        };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start || start.id !== event.pointerId || !(event.buttons & 1)) return;
        const nav = event.currentTarget;
        const delta = event.clientX - start.x;
        if (!nav.hasPointerCapture(start.id)) {
          if (Math.abs(delta) < 5 || nav.scrollWidth <= nav.clientWidth) return;
          nav.setPointerCapture(start.id);
        }
        nav.scrollLeft = start.left - delta;
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      {groups.map(({ dynasty: entry }) => (
        <LocalLink
          key={entry.id}
          draggable={false}
          to={{ search, hash: `#chronology-${entry.id}` }}
          aria-current={current === entry.id ? "location" : undefined}
          className="font-zh text-body"
        >
          {locale === "zh" ? entry.zh : entry.en}
        </LocalLink>
      ))}
    </nav>
  );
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

interface ReaderState {
  view: "list" | "3d";
  tree?: TreePosition;
}

function restoredReader(state: unknown): ReaderState {
  const reader = state as Partial<ReaderState> | null;
  return reader?.view === "3d" ? { view: "3d", tree: reader.tree } : { view: "list" };
}

export function CataloguePage() {
  const { t, locale } = useLocale();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const { values, set } = useListParams<ChronologyParams>(CHRONOLOGY_PARAM_SPEC);

  // 视图是临时 UI 状态，不进 URL（T19 §2.3）；筛选/年份仍由 URL 决定。
  // 从详情返回也要检查 WebGL，避免在不支持的设备上加载朝代树。
  const [requestedView, setView] = useState(() => restoredReader(location.state).view);
  const [timelineError, setTimelineError] = useState<string | null>(() =>
    requestedView === "3d" && !supportsWebgl2() ? "webgl2" : null
  );
  const view = timelineError === null ? requestedView : "list";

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

  const year = values.year;
  const dynasty = values.dynasty ?? "";
  const q = values.q ?? "";
  // 文本编辑会话：首键 push 返回点，其后逐键 replace（与作品页一致）。
  const editPushed = useRef(false);

  const windowParams = useMemo(() => chronologyWindowQuery(year), [year]);
  const params = useMemo(
    () => ({
      ...(dynasty ? { dynasty } : {}),
      ...(q ? { q } : {}),
      ...windowParams,
    }),
    [dynasty, q, windowParams]
  );

  const dynastiesQuery = useDynasties();
  const worksQuery = useChronologyWorks(params);
  const { hasNextPage, isFetching, isError, fetchNextPage } = worksQuery;
  // 提前接续，读者可以直接从朝代轴跳到末段，无需先滚到每批末尾。
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetching, isError, fetchNextPage, worksQuery.data]);

  const dynasties = useMemo(() => dynastiesQuery.data ?? [], [dynastiesQuery.data]);
  const items = useMemo(
    () => worksQuery.data?.pages.flatMap((batch) => batch.items) ?? [],
    [worksQuery.data]
  );
  const total = worksQuery.data?.pages[0].total ?? 0;

  // T52：优先按作品 ID（#work-<id>）定位；没有该片段时退回年份相交。
  const hashWorkId = useMemo(() => {
    const match = /^#work-(.+)$/.exec(location.hash);
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      // 分享链接可能在百分号编码中间被截断，仍可按年份阅读。
      return null;
    }
  }, [location.hash]);

  const focusMatch = useMemo(() => {
    if (hashWorkId) {
      const byHash = items.find((work) => work.id === hashWorkId);
      if (byHash) return byHash;
    }
    if (year === undefined) return null;
    return items.find((work) => workContainsYear(work, year)) ?? null;
  }, [items, year, hashWorkId]);

  const selectedDynasty = useMemo(
    () => dynasties.find((entry) => entry.id === dynasty) ?? null,
    [dynasties, dynasty]
  );

  function changeView(next: ReaderState["view"]) {
    if (next === "3d") {
      if (view === "3d") return;
      if (!supportsWebgl2()) {
        setTimelineError("webgl2");
        return;
      }
      setTimeline3DView(() => createTimeline3DView());
    }
    setTimelineError(null);
    setView(next);
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: { view: next } }
    );
  }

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

  const focusElementRef = useRef<HTMLLIElement | null>(null);
  const focusedKeyRef = useRef<string | null>(null);
  const focusKey = focusMatch ? `${view}:${focusMatch.id}` : null;

  useEffect(() => {
    // 三维视图不渲染列表行；回到列表时重新定位同一作品。
    if (view !== "list" || !focusMatch || location.hash.startsWith("#chronology-")) {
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
  }, [focusMatch, focusKey, view, location.hash]);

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

  // T52/T55：进入详情前把作品片段写回编年条目（replace），
  // 从详情返回时可回到同一处并重新聚焦同一作品。
  function rememberWork(workId: string, tree: TreePosition) {
    const hash = `#work-${encodeURIComponent(workId)}`;
    navigate(`${localePath("/chronology", locale)}${location.search}${hash}`, {
      replace: true,
      state: { view, tree },
    });
  }

  if (dynastiesQuery.isError) {
    return (
      <ErrorNotice
        message={String(dynastiesQuery.error)}
        onRetry={() => dynastiesQuery.refetch()}
      />
    );
  }
  if (worksQuery.isError && !worksQuery.data) {
    return <ErrorNotice message={String(worksQuery.error)} onRetry={() => worksQuery.refetch()} />;
  }

  function workRows(rows: WorkSummary[]) {
    return (
      <ol>
        {rows.map((work) => {
          const isFocus = focusMatch?.id === work.id;
          return (
            <li
              key={work.id}
              id={`work-${work.id}`}
              ref={isFocus ? focusElementRef : undefined}
              tabIndex={isFocus ? -1 : undefined}
              aria-current={isFocus ? "location" : undefined}
            >
              <WorkCard work={work} locale={locale} showDate />
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <div className="page chronology">
      <CollectionHeading
        title={t.catalogueTitle}
        hint={t.catalogueHint}
        count={worksQuery.data ? t.chronologyTotal(total) : undefined}
      />
      <div className="chronology-tools">
        <div className="collection-search">
          <Select
            value={dynasty}
            onChange={(event) =>
              set({ dynasty: event.target.value || undefined }, { history: "push" })
            }
            aria-label={t.dynastyLabel}
          >
            <option value="">{t.dynastyAll}</option>
            {dynasties.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {locale === "zh" ? entry.zh : entry.en}
              </option>
            ))}
          </Select>
          <SearchInput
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
          />
        </div>
        <div role="group" aria-label={t.chronologyViewModeLabel} className="chronology-mode">
          {(["list", "3d"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={view === mode}
              onClick={() => changeView(mode)}
              className="font-zh text-note"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              >
                {mode === "list" ? (
                  <path d="M3 6h3m3 0h12M3 12h3m3 0h12M3 18h3m3 0h12" />
                ) : (
                  <path d="M12 22V2m0 15-8-5m8 1 8-6m-8 2L6 5m6 14 7-4" />
                )}
              </svg>
              {mode === "list" ? t.chronologyView2D : t.chronologyView3D}
            </button>
          ))}
        </div>
      </div>

      {/* ── 年份定位提示：year 只定位，清除后回到全部年代 ── */}
      {year !== undefined && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-line-soft bg-surface-sunken px-3 py-2 font-kai text-note text-ink-2"
        >
          <span>{t.chronologyYearFocus(year, CHRONOLOGY_WINDOW_RADIUS)}</span>
          {worksQuery.data && items.length > 0 && !hasNextPage && !focusMatch && (
            <span className="text-ink-3">{t.chronologyYearMissing(year)}</span>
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

      {timelineFailureText && (
        <ErrorNotice message={timelineFailureText} onRetry={() => changeView("3d")} />
      )}

      {worksQuery.isFetchNextPageError && (
        <ErrorNotice message={String(worksQuery.error)} onRetry={() => fetchNextPage()} />
      )}
      {view === "3d" ? (
        <Timeline3DBoundary onError={(error) => setTimelineError(error.message)} fallback={null}>
          <Suspense fallback={<Loading label={t.chronology3DLoading} />}>
            {dynastiesQuery.isLoading || worksQuery.isLoading || worksQuery.isFetchingNextPage ? (
              <Loading />
            ) : (
              <Timeline3DView
                key={location.search}
                dynasties={selectedDynasty ? [selectedDynasty] : dynasties}
                works={items}
                initialPosition={restoredReader(location.state).tree}
                theme={theme}
                onRemember={rememberWork}
                onFailure={setTimelineError}
              />
            )}
          </Suspense>
        </Timeline3DBoundary>
      ) : (
        <>
          {worksQuery.isLoading && <ListSkeleton rows={8} />}

          {worksQuery.data && items.length === 0 && (
            <Empty label={t.noWorks} detail={activeFilterDetail || undefined} />
          )}

          {groups.length > 0 && (
            <>
              <DynastyIndex groups={groups} />

              <div className="grid gap-6">
                {groups.map(({ dynasty: entry, works, pending }) => (
                  <section
                    key={entry.id}
                    id={`chronology-${entry.id}`}
                    role="group"
                    aria-label={locale === "zh" ? entry.zh : entry.en}
                    tabIndex={-1}
                    className="chronology-group paper-card"
                  >
                    <header className="dynasty-caption">
                      <h2 className="font-zh font-semibold text-accent">
                        {locale === "zh" ? entry.zh : entry.en}
                      </h2>
                      {/* 朝代跨度仅作背景，不为未知朝代或待考作品生成时间点。 */}
                      {entry.start_year !== 0 && entry.end_year != null && entry.end_year !== 0 && (
                        <p className="font-reading tabular-nums text-body text-ink-2">
                          {formatAxisYear(entry.start_year, locale)}–
                          {formatAxisYear(entry.end_year, locale)}
                        </p>
                      )}
                      <p className="font-kai text-note text-ink-3">
                        {t.chronologyGroupCount(works.length + pending.length)}
                      </p>
                    </header>
                    <div className="min-w-0">
                      {works.length > 0 && <div className="dated-works">{workRows(works)}</div>}
                      {pending.length > 0 && (
                        <div className="pending-works">
                          <h3 className="font-kai text-note text-ink-2">
                            {t.chronologyPendingLabel}
                          </h3>
                          {workRows(pending)}
                        </div>
                      )}
                    </div>
                  </section>
                ))}
              </div>

              {worksQuery.isFetchingNextPage && <Loading />}
              <p className="mt-6 text-center font-kai text-caption text-ink-4">
                <LocalLink to="/works" className="text-accent no-underline hover:underline">
                  {t.navWorks}
                </LocalLink>
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
