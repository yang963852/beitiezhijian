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
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import type { Dynasty, WorkSummary } from "../api/client";
import { prefetchWorks, useChronologyWorks, useDynasties, useWorks } from "../api/queries";
import { useLocale } from "../i18n/use-locale";
import { useTheme } from "../theme/use-theme";
import { CHRONOLOGY_PARAM_SPEC, useListParams, type ChronologyParams } from "../lib/url-params";
import {
  CHRONOLOGY_WINDOW_RADIUS,
  chronologyWindowQuery,
  windowAroundYear,
  workChronology,
} from "../lib/chronology";
import { ScrollTimeline } from "../features/chronology/ScrollTimeline";
import { SCROLL_MAX_LAYERS } from "../features/chronology/scroll-projection";
import { numericMarkers, type TimelineWindow } from "../features/chronology/timeline-data";
import { supportsWebgl2 } from "../features/chronology/webgl-support";
import { formatCompositionDate } from "../lib/dates";
import { formatAxisYear } from "../features/chronology/cylinder-texture";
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
      className="dynasty-index"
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
        <Link
          key={entry.id}
          draggable={false}
          to={{ search, hash: `#chronology-${entry.id}` }}
          aria-current={current === entry.id ? "location" : undefined}
          className="font-zh text-body"
        >
          {locale === "zh" ? entry.zh : entry.en}
        </Link>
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

/** 尺度窗口的中心年：有数值锚点才给；年代待考或仅朝代的作品没有锚点，不给它们编造年份。 */
function anchorYearOf(work: WorkSummary | null): number | null {
  const info = work ? workChronology(work) : null;
  return info && info.numeric ? info.anchorYear : null;
}

/** 时间尺度（§03「缩放改用 十年 / 五十年 / 本朝」）：都是围绕同一中心年展开的窗口。 */
type ChronologyZoom = "decade" | "half" | "dynasty";
const DECADE_RADIUS = 5;

interface ReaderState {
  view: "list" | "3d";
  space: "scroll" | "cylinder";
  /** null 表示沿用默认尺度；尺度不进 URL，只留在这次浏览的返回点里。 */
  zoom: ChronologyZoom | null;
}

function restoredZoom(value: unknown): ChronologyZoom | null {
  return value === "decade" || value === "half" || value === "dynasty" ? value : null;
}

/**
 * 返回原处（§06）：只有本页面在明确动作时写下的返回点才恢复阅读方式、空间与尺度。
 * 分享链接与外部直达不带路由状态，因此仍从二维列表开始。
 */
function restoredReader(state: unknown): ReaderState {
  if (!state || typeof state !== "object") return { view: "list", space: "scroll", zoom: null };
  const value = state as { view?: unknown; space?: unknown; zoom?: unknown };
  return {
    view: value.view === "3d" ? "3d" : "list",
    space: value.space === "cylinder" ? "cylinder" : "scroll",
    zoom: restoredZoom(value.zoom),
  };
}

/** 展卷默认对照（§03）：当前项优先，再取年代最接近的两件；不足三层时全放。 */
function defaultComparison(works: readonly WorkSummary[], preferredId: string | null): string[] {
  if (works.length <= SCROLL_MAX_LAYERS) return works.map((work) => work.id);
  const anchor = (preferredId ? works.find((work) => work.id === preferredId) : null) ?? works[0];
  const anchorYear = workChronology(anchor).anchorYear ?? 0;
  const nearest = works
    .map((work, index) => ({
      id: work.id,
      index,
      distance: Math.abs((workChronology(work).anchorYear ?? 0) - anchorYear),
    }))
    .filter((entry) => entry.id !== anchor.id)
    .sort((left, right) => left.distance - right.distance || left.index - right.index)
    .slice(0, SCROLL_MAX_LAYERS - 1);
  return [anchor.id, ...nearest.map((entry) => entry.id)];
}

/** 对照层的显示顺序：早年在里层，同年按 ID 保证稳定。 */
function layerOrder(works: readonly WorkSummary[]): WorkSummary[] {
  return [...works].sort((left, right) => {
    const leftYear = workChronology(left).anchorYear ?? 0;
    const rightYear = workChronology(right).anchorYear ?? 0;
    if (leftYear !== rightYear) return leftYear - rightYear;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
}

export function CataloguePage() {
  const { t, locale } = useLocale();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { values, set } = useListParams<ChronologyParams>(CHRONOLOGY_PARAM_SPEC);

  // 视图是临时 UI 状态，不进 URL（T19 §2.3）；筛选/年份仍由 URL 决定。
  // 从作品详情后退回来时恢复阅读方式与空间；圆柱仍需先过 WebGL2 预检。
  const [view, setView] = useState<"list" | "3d">(() => restoredReader(location.state).view);
  const [space, setSpace] = useState<"scroll" | "cylinder">(() =>
    restoredReader(location.state).space === "cylinder" && supportsWebgl2() ? "cylinder" : "scroll"
  );
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(() => restoredReader(location.state).zoom);
  const [timelineAttempt, setTimelineAttempt] = useState(0);
  const [Timeline3DView, setTimeline3DView] = useState(createTimeline3DView);
  // 当前项（§03）：目录与两种空间共用；只有明确点选才会改写。
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(null);
  // 展卷上轴对照的作品 ID（按加入顺序，最多三层）；null 表示尚未挑选。
  const [comparedIds, setComparedIds] = useState<string[] | null>(null);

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
  // 展卷时保留上一批结果：换筛选参数的请求途中，派生出的片段窗口不会先消失。
  const worksQuery = useChronologyWorks(params, view === "3d");
  const { hasNextPage, isFetching, isError, isPlaceholderData, fetchNextPage } = worksQuery;
  // 提前接续，读者可以直接从朝代轴跳到末段，无需先滚到每批末尾。
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError && !isPlaceholderData) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetching, isError, isPlaceholderData, fetchNextPage, worksQuery.data]);

  const dynasties = useMemo(() => dynastiesQuery.data ?? [], [dynastiesQuery.data]);
  const items = useMemo(
    () => worksQuery.data?.pages.flatMap((batch) => batch.items) ?? [],
    [worksQuery.data]
  );
  const total = worksQuery.data?.pages[0].total ?? 0;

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

  const selectedDynasty = useMemo(
    () => dynasties.find((entry) => entry.id === dynasty) ?? null,
    [dynasties, dynasty]
  );

  // 展卷入口先给一段可读的片段（§02 第一次点展卷）：
  // 作品焦点 > 已选朝代 > 第一个确年作品 > 就地给可选时期并保留列表。
  const entryCandidate = useMemo(
    () => items.find((work) => workChronology(work).kind === "certain") ?? null,
    [items]
  );
  const focusedYear = year ?? anchorYearOf(focusMatch);
  const centerYear = focusedYear ?? anchorYearOf(entryCandidate);
  // 不按年份猜测并存政权的归属。本朝只取显式筛选或入口作品的朝代。
  const periodId = (focusMatch ?? (year === undefined ? entryCandidate : null))?.dynasty_id;
  const period = selectedDynasty ?? dynasties.find((entry) => entry.id === periodId);
  const hasPeriod = period?.end_year != null && period.start_year !== 0 && period.end_year !== 0;
  const defaultDynasty = focusedYear == null && selectedDynasty != null;
  const activeZoom =
    hasPeriod && (zoom === "dynasty" || centerYear == null || (!zoom && defaultDynasty))
      ? "dynasty"
      : zoom === "decade"
        ? "decade"
        : "half";
  const radius = activeZoom === "decade" ? DECADE_RADIUS : CHRONOLOGY_WINDOW_RADIUS;
  const timelineWindow = useMemo<TimelineWindow | null>(() => {
    if (activeZoom === "dynasty" && period?.end_year != null) {
      return { startYear: period.start_year, endYear: period.end_year };
    }
    if (centerYear == null) return null;
    const around = windowAroundYear(centerYear, radius);
    return { startYear: around.start, endYear: around.end };
  }, [activeZoom, centerYear, period, radius]);

  function changeZoom(next: ChronologyZoom) {
    setZoom(next);
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: { view, space, zoom: next } }
    );
  }

  /**
   * 明确切换对照空间（§07 两种空间用同一批作品对照）：
   * 展卷不依赖 WebGL；圆柱先过预检，不通过时留在展卷并说明原因。
   * 空间同样写回当前历史条目，返回时回到同一个空间。
   */
  function changeSpace(next: "scroll" | "cylinder") {
    if (next === "cylinder") {
      if (!supportsWebgl2()) {
        setTimelineError("webgl2");
        return;
      }
      // 新 lazy 类型：让一次失败后的重试重新调用 import()。
      setTimeline3DView(() => createTimeline3DView());
      setTimelineAttempt((attempt) => attempt + 1);
    }
    setTimelineError(null);
    setSpace(next);
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: { view, space: next, zoom } }
    );
  }

  /** 圆柱失败时退回展卷：同一批作品仍然可读，不需要回到二维列表。 */
  const failCylinder = (error: Error) => {
    setTimelineError(error.message || String(error));
    setSpace("scroll");
  };

  /**
   * 明确切换阅读方式时把视图写回当前历史条目（§06）：
   * 后退回到读者真正在读的那一屏，拖动镜头或筛选变化都不会伪造返回点。
   */
  function changeView(next: "list" | "3d") {
    setView(next);
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: { view: next, space, zoom } }
    );
  }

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
  // 只在三维模式且窗口确定时请求；与二维列表的连续读取分开缓存。
  const timelineQuery = useWorks(timelineParams, {
    enabled: view === "3d" && timelineWindow !== null,
  });
  const timelineItems = useMemo(() => timelineQuery.data?.items ?? [], [timelineQuery.data]);
  const markers = useMemo(
    () => (timelineWindow ? numericMarkers(timelineItems, timelineWindow) : []),
    [timelineItems, timelineWindow]
  );

  // 「筛选结果 N 件」不含时间窗：只按朝代与关键词计数（§02 数目和范围）。
  // 没有年份定位时列表查询本身就是这个计数，不必另发请求。
  const filterParams = useMemo(
    () => ({ ...(dynasty ? { dynasty } : {}), ...(q ? { q } : {}), page: 1, limit: 1 }),
    [dynasty, q]
  );
  const filterQuery = useWorks(filterParams, { enabled: view === "3d" && year !== undefined });
  const filteredTotal =
    year === undefined ? worksQuery.data?.pages[0].total : filterQuery.data?.total;
  const windowTotal = timelineQuery.data?.total ?? timelineItems.length;
  const offAxisCount = timelineItems.length - markers.length;

  // 侧栏与圆柱共用可上轴范围，仍用完整原始纪年，不把裁剪后的区间当作创作年代。
  const timelineWorks = useMemo(() => {
    const ids = new Set(markers.map((marker) => marker.workId));
    return timelineItems.filter((work) => ids.has(work.id));
  }, [markers, timelineItems]);

  // 当前项（§03/§06）：明确点选优先，其次是链接带来的作品焦点；
  // 选中项已不在窗口内时回退到焦点，不保留过期选择。
  const currentWorkId = useMemo(() => {
    const onAxis = new Set(timelineWorks.map((work) => work.id));
    if (selectedWorkId && onAxis.has(selectedWorkId)) return selectedWorkId;
    // 本朝目录可能超出二维列表的当前页，后退时仍可按片段恢复选中项。
    if (hashWorkId && onAxis.has(hashWorkId)) return hashWorkId;
    return focusMatch && onAxis.has(focusMatch.id) ? focusMatch.id : null;
  }, [selectedWorkId, hashWorkId, focusMatch, timelineWorks]);

  const directoryRows = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => {
    // 只在明确点选或链接焦点变化时相互定位（§06），不抢走正文的纵向滚动。
    const row = currentWorkId ? directoryRows.current.get(currentWorkId) : null;
    row?.scrollIntoView?.({ block: "nearest" });
  }, [currentWorkId]);

  // 展卷上轴的作品（§03「先选最多三条对照，其余留在同步目录」）：
  // 明确挑选优先；挑中的作品离开窗口后回退到默认对照，不留空层。
  const comparedWorks = useMemo(() => {
    const byId = new Map(timelineWorks.map((work) => [work.id, work]));
    if (comparedIds) {
      const picked = comparedIds
        .map((id) => byId.get(id))
        .filter((work): work is WorkSummary => Boolean(work));
      if (picked.length > 0 && (!currentWorkId || comparedIds.includes(currentWorkId)))
        return layerOrder(picked);
    }
    return layerOrder(
      defaultComparison(timelineWorks, currentWorkId)
        .map((id) => byId.get(id))
        .filter((work): work is WorkSummary => Boolean(work))
    );
  }, [comparedIds, timelineWorks, currentWorkId]);

  const scrollMarkers = useMemo(
    () => (timelineWindow ? numericMarkers(comparedWorks, timelineWindow) : []),
    [comparedWorks, timelineWindow]
  );
  const comparedSet = useMemo(() => new Set(comparedWorks.map((work) => work.id)), [comparedWorks]);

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
  function rememberWork(workId: string) {
    const hash = `#work-${encodeURIComponent(workId)}`;
    navigate(`/chronology${location.search}${hash}`, {
      replace: true,
      state: { view, space, zoom: activeZoom },
    });
  }

  function openWork(workId: string) {
    rememberWork(workId);
    navigate(`/works/${workId}`);
  }

  /** 目录或空间的明确点选：只同步当前项，不离开展卷。 */
  function selectWork(workId: string) {
    setSelectedWorkId(workId);
    // 展卷：点目录即上轴对照；满三层时替换最早加入的那一层。
    setComparedIds((previous) => {
      const current =
        previous?.filter((id) => comparedSet.has(id)) ??
        defaultComparison(timelineWorks, currentWorkId);
      if (current.includes(workId)) return current;
      const next = [...current];
      if (next.length >= SCROLL_MAX_LAYERS) next.shift();
      next.push(workId);
      return next;
    });
  }

  // 时间窗只是阅读片段：回到列表并去掉年份定位，就是全部筛选结果。
  function seeAllResults() {
    changeView("list");
    if (year !== undefined) set({ year: undefined }, { history: "push" });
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
                  <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10" />
                )}
              </svg>
              {mode === "list" ? t.chronologyView2D : t.chronologyView3D}
            </button>
          ))}
        </div>
      </div>

      {/* ── 年份定位提示：year 只定位，清除后回到全部年代 ── */}
      {year !== undefined && view === "list" && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-line-soft bg-surface-sunken px-3 py-2 font-kai text-note text-ink-2"
        >
          <span>{t.chronologyYearFocus(year, CHRONOLOGY_WINDOW_RADIUS)}</span>
          {view === "list" &&
            worksQuery.data &&
            items.length > 0 &&
            !hasNextPage &&
            !focusMatch && <span className="text-ink-3">{t.chronologyYearMissing(year)}</span>}
          <button
            type="button"
            onClick={() => set({ year: undefined }, { history: "push" })}
            className="min-h-[44px] px-2 text-accent hover:text-accent-strong hover:underline"
          >
            {t.chronologyClearYear}
          </button>
        </div>
      )}

      {view === "3d" && timelineFailureText && (
        <ErrorNotice message={timelineFailureText} onRetry={() => changeSpace("cylinder")} />
      )}

      {view === "3d" && timelineWindow ? (
        <section aria-label={t.chronologyView3D} className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div role="group" aria-label={t.chronologySpaceLabel} className="chronology-mode">
              {(["scroll", "cylinder"] as const).map((entry) => (
                <button
                  key={entry}
                  type="button"
                  aria-pressed={space === entry}
                  onClick={() => changeSpace(entry)}
                  className="font-zh text-note"
                >
                  {entry === "scroll" ? t.chronologySpaceScroll : t.chronologySpaceCylinder}
                </button>
              ))}
            </div>
            <div role="group" aria-label={t.chronologyZoom} className="chronology-mode">
              {(["decade", "half", "dynasty"] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={activeZoom === level}
                  disabled={level === "dynasty" ? !hasPeriod : centerYear == null}
                  onClick={() => changeZoom(level)}
                  className="font-zh text-note disabled:opacity-50"
                >
                  {level === "decade"
                    ? t.chronologyDecade
                    : level === "half"
                      ? t.chronologyHalfCentury
                      : t.chronologyFullDynasty}
                </button>
              ))}
            </div>
            <span className="font-reading text-note tabular-nums">
              {formatAxisYear(timelineWindow.startYear, locale)}–
              {formatAxisYear(timelineWindow.endYear, locale)}
            </span>
            {activeZoom !== "dynasty" && (
              <p
                role="status"
                className="m-0 rounded-md border border-line-soft bg-surface-sunken px-3 py-2 font-kai text-note text-ink-2"
              >
                {year === undefined
                  ? t.chronology3DEntryFrom(radius)
                  : t.chronologyYearFocus(year, radius)}
              </p>
            )}
          </div>
          <div className="timeline-reader">
            <div className="relative min-w-0 overflow-hidden bg-surface">
              {!timelineQuery.data ? (
                timelineQuery.isLoading && <Loading label={t.chronology3DLoading} />
              ) : space === "scroll" ? (
                <ScrollTimeline
                  window={timelineWindow}
                  markers={scrollMarkers}
                  label={t.chronologyScrollLabel}
                  selectedWorkId={currentWorkId}
                  onSelectWork={selectWork}
                  onOpenWork={openWork}
                />
              ) : (
                <div className="relative h-full w-full cursor-grab active:cursor-grabbing">
                  <Timeline3DBoundary
                    key={timelineAttempt}
                    fallback={
                      <div className="p-4">
                        <Loading label={t.chronology3DLoading} />
                      </div>
                    }
                    onError={failCylinder}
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
                        selectedWorkId={currentWorkId}
                        onSelectWork={selectWork}
                        onOpenWork={openWork}
                        onFailure={failCylinder}
                      />
                    </Suspense>
                  </Timeline3DBoundary>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-2 top-2 font-kai text-caption text-ink-3"
                  >
                    {t.chronology3DLate} ↑
                  </span>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute bottom-2 left-2 font-kai text-caption text-ink-3"
                  >
                    {t.chronology3DEarly} ↓
                  </span>
                </div>
              )}
            </div>
            <div className="timeline-directory">
              <div className="sticky top-0 bg-surface-sunken px-4 py-3">
                {filteredTotal !== undefined && timelineQuery.data && (
                  <h2 className="m-0 font-kai text-body text-ink-2">
                    {t.chronology3DScope(filteredTotal, windowTotal)}
                  </h2>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {timelineQuery.data && windowTotal > timelineItems.length && (
                    <span className="font-kai text-caption text-ink-3">
                      {t.chronologyTruncated(timelineItems.length)}
                    </span>
                  )}
                  {offAxisCount > 0 && (
                    <span className="font-kai text-caption text-ink-3">
                      {t.chronology3DOffAxis(offAxisCount)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={seeAllResults}
                    className="min-h-[44px] font-kai text-caption text-accent hover:text-accent-strong hover:underline"
                  >
                    {t.chronologySeeAllResults}
                  </button>
                </div>
                {space === "scroll" && (
                  <p className="m-0 font-kai text-caption text-ink-3">
                    {t.chronologyScrollMaxLayers(SCROLL_MAX_LAYERS)}
                  </p>
                )}
              </div>
              {timelineQuery.isError && (
                <ErrorNotice
                  message={String(timelineQuery.error)}
                  onRetry={() => timelineQuery.refetch()}
                />
              )}
              {timelineQuery.data && markers.length === 0 && (
                <Empty label={t.chronology3DNoNumeric} />
              )}
              <ol>
                {timelineWorks.map((work) => {
                  const isCurrent = work.id === currentWorkId;
                  const title = (locale === "en" && work.title_en) || work.title_zh;
                  const onScroll = space === "scroll" && comparedSet.has(work.id);
                  return (
                    <li
                      key={work.id}
                      ref={(node) => {
                        if (node) directoryRows.current.set(work.id, node);
                        else directoryRows.current.delete(work.id);
                      }}
                      aria-current={isCurrent ? "true" : undefined}
                    >
                      <button
                        type="button"
                        onClick={() => selectWork(work.id)}
                        className="flex w-full cursor-pointer flex-wrap items-baseline justify-between gap-x-4 border-b border-line-soft px-4 py-3 text-left wrap-anywhere hover:bg-surface-hover hover:text-accent focus-visible:-outline-offset-2"
                      >
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-zh font-semibold">{title}</span>
                          {onScroll && (
                            <span className="font-kai text-caption text-accent">
                              {t.chronologyScrollOnAxis}
                            </span>
                          )}
                        </span>
                        <span className="font-kai text-note text-ink-3">
                          {formatCompositionDate(work.composition_date, locale, work.chronology)}
                        </span>
                      </button>
                      {isCurrent && (
                        // 单击只同步当前项；要进详情再点这里的题名（§03）。
                        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft px-4 pb-3 font-kai text-caption text-ink-3">
                          {work.script && <span>{work.script}</span>}
                          {work.object_count > 0 && (
                            <span className="tabular-nums">
                              {t.survivingLabel} {work.surviving_object_count}/{work.object_count}
                            </span>
                          )}
                          <Link
                            to={`/works/${work.id}`}
                            aria-label={`${title} · ${t.detailLabel}`}
                            onClick={() => rememberWork(work.id)}
                            className="text-accent no-underline hover:underline"
                          >
                            {t.detailLabel} →
                          </Link>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-kai text-note text-ink-3">
            {/* 展卷的说明已经画在画布下沿，不再在页面上重复一遍。 */}
            {space === "cylinder" && <span>{t.chronology3DCaption}</span>}
            <button
              type="button"
              onClick={() => changeView("list")}
              className="min-h-[44px] px-2 text-accent hover:text-accent-strong hover:underline"
            >
              {t.chronologyBackToList}
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* 没有可上轴的片段时：就地给可选时期，二维列表继续可读（§02）。 */}
          {view === "3d" && (
            <section aria-label={t.chronologyView3D} className="mb-4">
              <Empty
                label={
                  selectedDynasty && selectedDynasty.end_year == null
                    ? t.chronology3DOpenEnded
                    : t.chronology3DNoWindow
                }
              />
              <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-2">
                {dynasties
                  .filter((entry) => entry.end_year != null)
                  .map((entry) => (
                    <button
                      type="button"
                      key={entry.id}
                      className="min-h-12 cursor-pointer rounded-md border border-line bg-surface px-2 font-zh text-body hover:border-accent hover:text-accent"
                      onClick={() => set({ dynasty: entry.id }, { history: "push" })}
                    >
                      {locale === "zh" ? entry.zh : entry.en}
                    </button>
                  ))}
              </div>
            </section>
          )}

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
                    className="chronology-group"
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
              {worksQuery.isFetchNextPageError && (
                <ErrorNotice message={String(worksQuery.error)} onRetry={() => fetchNextPage()} />
              )}

              <p className="mt-6 text-center font-kai text-caption text-ink-4">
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
