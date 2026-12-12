/**
 * 展卷（§03 编年）：年尺固定在原处，纸层转动，题名始终正对读者。
 *
 * 与圆柱（Timeline3D）用同一批作品对照：圆柱看全部先后，展卷只摊开最多三层，
 * 其余留在同步目录。本视图不依赖 WebGL，没有 WebGL 2 或帧率不足时仍可阅读。
 *
 * 组件只负责投影与交互；窗口、对照作品与当前项由页面给出。
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useLocale } from "../../i18n/use-locale";
import { formatAxisYear } from "./cylinder-texture";
import {
  beginGesture,
  cancelGesture,
  createGesture,
  endGesture,
  moveGesture,
  type GestureState,
} from "./gesture";
import {
  axisRatio,
  axisYear,
  clampScrollAngle,
  paperLinePath,
  paperPath,
  paperCenterY,
  projectScrollPoint,
  rulerX,
  SCROLL_DRAG_TURNS,
  SCROLL_FRONT_ANGLE,
  SCROLL_MAX_LAYERS,
  SCROLL_OBLIQUE_ANGLE,
  scrollFrame,
  type ScrollPoint,
} from "./scroll-projection";
import { yearTicks, type ChronologyMarker, type TimelineWindow } from "./timeline-data";

export interface ScrollTimelineProps {
  window: TimelineWindow;
  /** 上轴对照的作品，按层序排列（0 最远）；超过三层只取前三层。 */
  markers: readonly ChronologyMarker[];
  /** 画布的无障碍名称；目录仍是完整的等效阅读路径。 */
  label: string;
  /** 当前项（§03）：年尺上的年标转为朱色，目录据此同步。 */
  selectedWorkId?: string | null;
  /** 点选一件作品：只做当前项同步，不离开展卷。 */
  onSelectWork?: (workId: string) => void;
  /** 再点一次当前项才进入详情（§03：单击预览，再点题名进详情）。 */
  onOpenWork?: (workId: string) => void;
}

const DEFAULT_WIDTH = 800;
const DEFAULT_HEIGHT = 520;
const LABEL_GAP = 14;
const HIT_RADIUS = 22;
const TITLE_BUDGET = 36;
const ARROW_SIZE = 9;
const ARROW_SPAN = 0.02;
/**
 * 拖动结束后浏览器补发的 click（触屏上会稍晚一点）不算点选。
 * 只在这段时间内屏蔽，之后仍为假的标记不会吞掉下一次真正的点选。
 */
const CLICK_SUPPRESSION_MS = 150;

/** 标题过宽时截断；完整标题由目录承担。 */
function fitTitle(title: string, available: number): string {
  // 给省略号和描边留出空间，窄屏上按标记所在一侧的实际宽度截断。
  const budget = Math.min(TITLE_BUDGET, Math.floor((available - 22) / 10));
  const chars = [...title];
  let width = 0;
  for (let index = 0; index < chars.length; index += 1) {
    width += /[^\x20-\x7e]|[MW]/.test(chars[index]) ? 2 : 1;
    if (width > budget) return `${chars.slice(0, Math.max(index, 1)).join("")}…`;
  }
  return title;
}

function suppressNextClick(
  flag: { current: boolean },
  timer: { current: ReturnType<typeof setTimeout> | null }
) {
  flag.current = true;
  if (timer.current !== null) clearTimeout(timer.current);
  timer.current = setTimeout(() => {
    flag.current = false;
    timer.current = null;
  }, CLICK_SUPPRESSION_MS);
}

function arrowHead(tip: ScrollPoint, from: ScrollPoint): string {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const baseX = tip.x - ux * ARROW_SIZE;
  const baseY = tip.y - uy * ARROW_SIZE;
  const px = -uy * ARROW_SIZE * 0.5;
  const py = ux * ARROW_SIZE * 0.5;
  return `M${tip.x.toFixed(1)} ${tip.y.toFixed(1)} L${(baseX + px).toFixed(1)} ${(
    baseY + py
  ).toFixed(1)} L${(baseX - px).toFixed(1)} ${(baseY - py).toFixed(1)} Z`;
}

export function ScrollTimeline({
  window: timelineWindow,
  markers,
  label,
  selectedWorkId = null,
  onSelectWork,
  onOpenWork,
}: ScrollTimelineProps) {
  const { t, locale } = useLocale();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const markerRefs = useRef<Array<SVGGElement | null>>([]);
  const gestureRef = useRef<GestureState>(createGesture(SCROLL_OBLIQUE_ANGLE));
  const suppressClick = useRef(false);
  const suppressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [angle, setAngle] = useState(SCROLL_OBLIQUE_ANGLE);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const layers = useMemo(() => markers.slice(0, SCROLL_MAX_LAYERS), [markers]);
  const frame = useMemo(
    () => scrollFrame(size?.width ?? DEFAULT_WIDTH, size?.height ?? DEFAULT_HEIGHT, layers.length),
    [size, layers.length]
  );
  const ticks = useMemo(
    () => yearTicks(timelineWindow, Math.max(3, Math.floor(frame.span / 90))),
    [timelineWindow, frame.span]
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (width > 0 && height > 0) setSize({ width, height });
    };
    // 首帧在下一帧测量：挂载时布局尚未稳定，同步 setState 会多渲染一次。
    const frameHandle = requestAnimationFrame(measure);
    if (typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(frameHandle);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => {
      cancelAnimationFrame(frameHandle);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      const state = gestureRef.current;
      if (state.pointerId === null || event.pointerId !== state.pointerId) return;
      const width = stageRef.current?.clientWidth || DEFAULT_WIDTH;
      const result = moveGesture(state, {
        x: event.clientX,
        y: event.clientY,
        width: width * SCROLL_DRAG_TURNS,
      });
      const rotation = result.rotation === null ? null : clampScrollAngle(result.rotation);
      // 夹住角度后写回手势：否则拖过边界的那一段会在反向拖动时先“空转”。
      gestureRef.current = rotation === null ? result.state : { ...result.state, angle: rotation };
      if (rotation !== null) setAngle(rotation);
    };
    const handleUp = (event: PointerEvent) => {
      const state = gestureRef.current;
      if (state.pointerId === null || event.pointerId !== state.pointerId) return;
      const result = endGesture(state);
      gestureRef.current = result.state;
      if (result.click === null) suppressNextClick(suppressClick, suppressTimer);
    };
    const handleCancel = (event: PointerEvent) => {
      const state = gestureRef.current;
      if (state.pointerId === null || event.pointerId !== state.pointerId) return;
      gestureRef.current = cancelGesture(state);
      suppressNextClick(suppressClick, suppressTimer);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    suppressClick.current = false;
    if (event.isPrimary === false) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    gestureRef.current = beginGesture(gestureRef.current, {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      isPrimary: true,
      button: event.button,
    });
  };

  // 单击只同步当前项；再点一次当前项才进入详情（§03）。
  const activate = (workId: string) => {
    if (workId === selectedWorkId) onOpenWork?.(workId);
    else onSelectWork?.(workId);
  };

  // 拖动后补发的那一次 click 不是点选；键盘没有补发的 click，不受它影响。
  const handleClick = (workId: string) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    activate(workId);
  };

  const handleKey = (event: ReactKeyboardEvent<SVGGElement>, index: number, workId: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate(workId);
      return;
    }
    if (event.key === "Escape") {
      // 退出场景：焦点离开画布，回到页面本身的滚动与阅读。
      event.currentTarget.blur();
      return;
    }
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    markerRefs.current[index + step]?.focus();
  };

  const anchors = layers.map((marker) =>
    rulerX(frame, marker.isRange ? marker.endYear : marker.startYear, timelineWindow)
  );
  const years = layers.map((marker) => (marker.isRange ? marker.endYear : marker.startYear));
  // 区间裁剪点与约年都不能用来断言两件作品的确切年差。
  const spanYears =
    years.length > 1 && layers.every((marker) => marker.kind === "certain")
      ? axisYear(Math.max(...years)) - axisYear(Math.min(...years))
      : null;
  // 年尺保留所有点，题名旁补充挤不下的年份。当前项优先占用文字位置。
  const gap = timelineWindow.startYear < 0 ? 106 : 56;
  const available = (x: number) => x >= gap / 2 && x <= frame.width - gap / 2;
  const labels = new Set<number>();
  const occupied: number[] = [];
  const reserve = (x: number) => {
    if (!available(x) || occupied.some((other) => Math.abs(x - other) < gap)) return false;
    occupied.push(x);
    return true;
  };
  const selectedIndex = layers.findIndex((marker) => marker.workId === selectedWorkId);
  for (const index of new Set([selectedIndex, ...layers.keys()])) {
    if (index >= 0 && !layers[index].isRange && reserve(anchors[index])) labels.add(index);
  }
  const visibleTicks = new Set(
    ticks.filter((year) => reserve(rulerX(frame, year, timelineWindow)))
  );
  // 题名的描边底色：与纸面同色，让字压在线条上也读得清。
  const halo = "scroll-halo";

  return (
    <div className="flex h-full w-full flex-col" data-testid="scroll-timeline">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
        <div role="group" aria-label={t.chronologyScrollViewLabel} className="flex gap-1">
          {(
            [
              [SCROLL_FRONT_ANGLE, t.chronologyScrollFront],
              [SCROLL_OBLIQUE_ANGLE, t.chronologyScrollOblique],
            ] as const
          ).map(([target, text]) => (
            <button
              key={text}
              type="button"
              aria-pressed={Math.abs(angle - target) < 0.01}
              onClick={() => {
                gestureRef.current = createGesture(target);
                setAngle(target);
              }}
              className="min-h-[44px] cursor-pointer rounded-md border border-line px-3 font-zh text-note text-ink-2 hover:border-accent hover:text-accent aria-pressed:border-accent aria-pressed:text-accent"
            >
              {text}
            </button>
          ))}
        </div>
        <p className="m-0 font-kai text-caption text-ink-3">{t.chronologyScrollHint}</p>
      </div>
      <div
        ref={stageRef}
        className="scroll-timeline-stage relative min-h-0 flex-1"
        onPointerDown={handlePointerDown}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          role="group"
          aria-label={label}
          className="block"
        >
          <defs>
            <linearGradient id="scroll-paper" x2="0.8" y2="1">
              <stop style={{ stopColor: "var(--color-surface)" }} />
              <stop offset="0.52" style={{ stopColor: "var(--color-canvas)" }} />
              <stop offset="1" style={{ stopColor: "var(--color-line)" }} />
            </linearGradient>
          </defs>
          {(spanYears === null || frame.width >= (locale === "en" ? 500 : 340)) && (
            <text x={20} y={28} className="font-kai text-caption fill-ink-3" textAnchor="start">
              {t.chronologyScrollCaption}
            </text>
          )}
          {spanYears !== null && (
            <text
              x={frame.width - 20}
              y={28}
              className="font-zh text-body fill-accent"
              textAnchor="end"
            >
              {t.chronologyScrollSpan(spanYears)}
            </text>
          )}
          {layers.length === 0 && (
            // 窗口里没有可上轴的作品：年尺仍在，告诉读者这一段是空的。
            <text
              x={frame.width / 2}
              y={paperCenterY(frame)}
              textAnchor="middle"
              className="font-kai text-note fill-ink-3"
            >
              {t.chronologyScrollEmpty}
            </text>
          )}
          {layers.map((marker, index) => (
            <path
              key={`paper-${marker.workId}`}
              d={paperPath(frame, index, angle)}
              fill="url(#scroll-paper)"
              className="stroke-line"
              strokeWidth={0.8}
            />
          ))}
          <line
            x1={frame.margin}
            y1={frame.rulerY}
            x2={frame.margin + frame.span}
            y2={frame.rulerY}
            className="stroke-ink"
            strokeWidth={1}
            opacity={0.7}
          />
          {ticks.map((year) => {
            const x = rulerX(frame, year, timelineWindow);
            return (
              <g key={`tick-${year}`}>
                <line
                  x1={x}
                  y1={frame.rulerY}
                  x2={x}
                  y2={frame.rulerY + 8}
                  className="stroke-ink"
                  strokeWidth={0.7}
                  opacity={0.5}
                />
                {visibleTicks.has(year) && (
                  <text
                    x={x}
                    y={frame.rulerY + 24}
                    className="font-reading text-caption tabular-nums fill-ink-3"
                    textAnchor="middle"
                  >
                    {formatAxisYear(year, locale)}
                  </text>
                )}
              </g>
            );
          })}
          {layers.map((marker, index) => {
            const selected = marker.workId === selectedWorkId;
            // 当前项用朱色（§05：朱色只留给当前位置），其余用墨色。
            const stroke = selected ? "stroke-accent" : "stroke-ink";
            const fill = selected ? "fill-accent" : "fill-ink";
            const anchorYear = years[index];
            const point = projectScrollPoint(frame, {
              ratio: axisRatio(anchorYear, timelineWindow),
              layer: index,
              angle,
            });
            const startRatio = axisRatio(marker.startYear, timelineWindow);
            const endRatio = axisRatio(marker.endYear, timelineWindow);
            const pointAt = (ratio: number) =>
              projectScrollPoint(frame, { ratio, layer: index, angle });
            const left = point.x > frame.width / 2;
            const title = (locale === "en" && marker.titleEn) || marker.title;
            const labelWidth = (left ? point.x : frame.width - point.x) - LABEL_GAP;
            return (
              <g key={marker.workId}>
                <line
                  x1={point.x}
                  y1={point.y}
                  x2={anchors[index]}
                  y2={frame.rulerY}
                  className={stroke}
                  strokeWidth={selected ? 1.5 : 0.8}
                  opacity={selected ? 0.8 : 0.35}
                />
                <g
                  ref={(node) => {
                    markerRefs.current[index] = node;
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={title}
                  aria-current={selected ? "true" : undefined}
                  data-work-id={marker.workId}
                  className="scroll-marker"
                  onClick={() => handleClick(marker.workId)}
                  onKeyDown={(event) => handleKey(event, index, marker.workId)}
                >
                  {marker.isRange && (
                    <>
                      <path
                        d={paperLinePath(frame, index, 0, angle, startRatio, endRatio)}
                        fill="none"
                        className={stroke}
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                      {marker.openStart && (
                        <path
                          d={arrowHead(pointAt(startRatio), pointAt(startRatio + ARROW_SPAN))}
                          className={fill}
                        />
                      )}
                      {marker.openEnd && (
                        <path
                          d={arrowHead(pointAt(endRatio), pointAt(endRatio - ARROW_SPAN))}
                          className={fill}
                        />
                      )}
                    </>
                  )}
                  <circle
                    className="scroll-marker-ring stroke-accent"
                    cx={point.x}
                    cy={point.y}
                    r={11}
                    fill="none"
                    strokeWidth={2}
                  />
                  {selected && (
                    <circle cx={point.x} cy={point.y} r={15} className={fill} opacity={0.11} />
                  )}
                  {marker.kind === "approximate" ? (
                    <circle
                      className={`scroll-marker-dot fill-surface ${stroke}`}
                      cx={point.x}
                      cy={point.y}
                      r={6}
                      strokeWidth={1.6}
                    />
                  ) : (
                    <circle
                      className={`scroll-marker-dot ${fill}`}
                      cx={point.x}
                      cy={point.y}
                      r={5}
                    />
                  )}
                  {marker.kind === "approximate" && (
                    <text
                      x={point.x}
                      y={point.y - 14}
                      className={`font-kai text-caption ${fill} ${halo}`}
                      textAnchor="middle"
                      strokeWidth={4}
                      paintOrder="stroke"
                    >
                      {t.chronologyScrollApproximate}
                    </text>
                  )}
                  <text
                    x={point.x + (left ? -LABEL_GAP : LABEL_GAP)}
                    y={point.y - 6}
                    className={`font-zh text-body ${fill} ${halo}`}
                    textAnchor={left ? "end" : "start"}
                    strokeWidth={4}
                    paintOrder="stroke"
                  >
                    {fitTitle(title, labelWidth)}
                  </text>
                  {!marker.isRange && !labels.has(index) && (
                    <text
                      x={point.x + (left ? -LABEL_GAP : LABEL_GAP)}
                      y={point.y + 14}
                      textAnchor={left ? "end" : "start"}
                      className={`font-reading text-caption tabular-nums ${fill} ${halo}`}
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {formatAxisYear(anchorYear, locale)}
                    </text>
                  )}
                  <circle cx={point.x} cy={point.y} r={HIT_RADIUS} fill="transparent" />
                </g>
                {/* 年尺上的年标：与圆点同属一件作品，但只做指针，避免重复进入读屏。 */}
                <g
                  aria-hidden="true"
                  onClick={() => handleClick(marker.workId)}
                  className="cursor-pointer"
                >
                  <circle cx={anchors[index]} cy={frame.rulerY} r={4} className={fill} />
                  {labels.has(index) && (
                    <text
                      x={anchors[index]}
                      y={frame.rulerY + 24}
                      className={`font-reading text-body tabular-nums ${fill} ${halo}`}
                      textAnchor="middle"
                      strokeWidth={4}
                      paintOrder="stroke"
                    >
                      {formatAxisYear(anchorYear, locale)}
                    </text>
                  )}
                </g>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default ScrollTimeline;
