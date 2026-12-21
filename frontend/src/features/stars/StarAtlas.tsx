/**
 * 书家星图：总图按朝代聚合成星系，进入单个朝代（或搜索只剩一个朝代）后
 * 展开为书家星点，右侧 StarReader 展示选中书家的关系与出处。
 *
 * 交互约定：星点用真实 <button> 承载键盘与读屏；缩放只放大星图平面，放大后
 * 可拖动平移；悬停/聚焦/选中会高亮相邻关系线、压暗其余连线（图形本身不表示
 * 书家地位）。关系端点缺失或指向自身时不画线。
 */

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PersonRelation, PersonSummary } from "../../api/client";
import { usePersonRelations } from "../../api/queries";
import { useLocale } from "../../i18n/use-locale";
import { entityName } from "../../lib/localized";
import { drawSky, starPositions, starStyle } from "./sky";
import { StarReader } from "./StarReader";
import "./stars.css";

export interface PersonGroup {
  key: string;
  dynastyName: string | null;
  people: PersonSummary[];
}

interface AtlasProps {
  groups: PersonGroup[];
  group?: PersonGroup;
  selectedId?: string;
  searching: boolean;
  onExplore: (dynasty?: string, star?: string, clearSearch?: boolean) => void;
}

// 总图合并同一对朝代之间的多条线。近看时只连接两端都在场的书家。
function connections(groups: PersonGroup[], relations: PersonRelation[], overview: boolean) {
  // 总图给每个朝代建索引，近景给每位书家建索引；两套索引共用同一套去重逻辑。
  const indices = new Map<string, number>();
  groups.forEach((group, i) =>
    group.people.forEach((person, j) => indices.set(person.id, overview ? i : j))
  );
  const pairs = new Map<string, [number, number]>();
  for (const rel of relations) {
    const a = indices.get(rel.from_id),
      b = indices.get(rel.to_id);
    if (a === undefined || b === undefined || a === b) continue;
    pairs.set([Math.min(a, b), Math.max(a, b)].join("-"), [a, b]);
  }
  return Array.from(pairs.values());
}

export function StarAtlas({ groups, group, selectedId, searching, onExplore }: AtlasProps) {
  const { t, locale } = useLocale();
  const relations = usePersonRelations();
  // 搜索结果只剩一个朝代时直接展开近景，省去用户再点一次星系；
  // 其他情况下总图展示全部有书家的朝代。
  const focused = group ?? (searching && groups.length === 1 ? groups[0] : undefined);
  const selected = focused?.people.find((item) => item.id === selectedId);
  // 总图节点是朝代（size 用于星系大小与计数），近景节点是书家（不按人数放大）。
  const nodes = useMemo(
    () =>
      focused
        ? focused.people.map((person) => ({
            id: person.id,
            name: entityName(person, locale),
            size: 0,
          }))
        : groups.map((item) => ({
            id: item.key,
            name: item.dynastyName ?? t.periodUnknownLabel,
            size: item.people.length,
          })),
    [groups, focused, locale, t]
  );
  // 近景只连接当前朝代内两端都在场的书家；总图按朝代聚合关系线。
  const edges = connections(focused ? [focused] : groups, relations.data ?? [], !focused);
  const title = focused ? (focused.dynastyName ?? t.periodUnknownLabel) : t.starOverview;
  return (
    <section className="star-atlas atlas-sheet" aria-label={t.starMap}>
      <StarField
        // 切换朝代或总图时重挂载，重置缩放、滚动和悬停状态。
        key={focused?.key ?? "overview"}
        nodes={nodes}
        title={title}
        overview={!focused}
        edges={edges}
        selected={selected?.id}
        onSelect={(id) => (focused ? onExplore(focused.key, id) : onExplore(id))}
        onBack={() => onExplore(undefined, undefined, searching)}
      />
      {selected && (
        <StarReader
          // 切换选中书家时重挂载，让面板滚动和窄屏定位回到顶部。
          key={selected.id}
          person={selected}
          onClose={() => onExplore(focused?.key)}
          onVisit={(person) => onExplore(person.dynasty_id ?? "__undated__", person.id, true)}
        />
      )}
      {relations.isError && !selected && (
        <button className="p-3 text-accent" onClick={() => relations.refetch()}>
          {t.starFailed} · {t.retry}
        </button>
      )}
    </section>
  );
}

interface FieldProps {
  nodes: { id: string; name: string; size: number }[];
  title: string;
  overview: boolean;
  edges: [number, number][];
  selected?: string;
  onSelect: (id: string) => void;
  onBack: () => void;
}

function StarField({ nodes, title, overview, edges, selected, onSelect, onBack }: FieldProps) {
  const { t, locale } = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moving: boolean } | null>(
    null
  );
  // narrow 由实际容器宽度决定，而非 window 宽度，侧栏出现时星图区会更窄。
  const [narrow, setNarrow] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [hovered, setHovered] = useState<string>();
  const points = useMemo(
    () => starPositions(nodes.length, overview, narrow),
    [nodes.length, narrow, overview]
  );
  // 悬停优先于键盘选中：移开鼠标后回到已选节点的高亮。
  const active = hovered ?? selected;
  const rows = Math.ceil(nodes.length / (narrow ? 3 : 6));

  useLayoutEffect(() => {
    const box = viewport.current!;
    const sky = canvas.current!;
    const render = () => {
      const compact = box.clientWidth < 600;
      // 宽度跨过紧凑阈值时先更新排布，等下一次 effect 按新布局定位。
      if (compact !== narrow) {
        setNarrow(compact);
        return;
      }
      // 用实际缩放后的尺寸定位，避免样式变化生效前读到旧宽度。
      const index = nodes.findIndex((node) => node.id === selected);
      const center = points[index] ?? { x: 50, y: 50 };
      box.scrollLeft = (box.scrollWidth * center.x) / 100 - box.clientWidth / 2;
      // 原倍率的多行星图从第一排开始，避免窄屏居中时切掉最早的朝代。
      box.scrollTop =
        index < 0 && zoom === 1 ? 0 : (box.scrollHeight * center.y) / 100 - box.clientHeight / 2;
      drawSky(sky);
    };
    if (typeof ResizeObserver === "undefined") {
      render();
      return;
    }
    // 观察 canvas 而不是 window：星图容器随侧栏和筛选变化而变。
    const observer = new ResizeObserver(render);
    observer.observe(sky);
    return () => observer.disconnect();
  }, [points, overview, nodes, narrow, selected, zoom]);

  return (
    <div className="star-field font-zh" lang={locale}>
      <header className="atlas-heading">
        <h2>{title}</h2>
        {!overview && (
          <button type="button" className="font-kai" onClick={onBack} aria-label={t.starBack}>
            ‹ {t.starBack}
          </button>
        )}
      </header>
      <div
        className="star-viewport"
        ref={viewport}
        data-zoomed={zoom > 1}
        onPointerDown={(e) => {
          drag.current = null;
          // 仅放大后允许鼠标左键拖动；未缩放时保留正常滚轮/触控板滚动与触摸操作。
          if (zoom === 1 || e.button !== 0 || e.pointerType === "touch") return;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            left: e.currentTarget.scrollLeft,
            top: e.currentTarget.scrollTop,
            moving: false,
          };
        }}
        onPointerMove={(e) => {
          const origin = drag.current;
          if (!origin || !e.buttons) return;
          const dx = e.clientX - origin.x,
            dy = e.clientY - origin.y;
          // 5px 阈值内仍视为点击星点，超过后才进入拖动并捕获指针。
          if (!origin.moving && Math.hypot(dx, dy) < 5) return;
          origin.moving = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.scrollTo(origin.left - dx, origin.top - dy);
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClickCapture={(event) => {
          // 拖动结束浏览器会补发 click，在捕获阶段拦截，避免误选星点。
          if (drag.current?.moving && event.detail > 0) event.stopPropagation();
          drag.current = null;
        }}
      >
        <div
          className="star-plane"
          style={{
            width: zoom * 100 + "%",
            height: zoom * 100 + "%",
            minHeight: Math.max(365, rows * (narrow ? 113 : 152)) * zoom,
          }}
        >
          <canvas aria-hidden="true" ref={canvas} />
          {/* 关系线用二次曲线略向上拱；non-scaling-stroke 保证放大后线宽不变。 */}
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            {edges.map(([a, b]) => {
              const start = points[a]!,
                end = points[b]!;
              // 与当前悬停/选中节点相邻的线高亮，其余线在聚焦时压暗。
              const highlight = active && (active === nodes[a]!.id || active === nodes[b]!.id);
              return (
                <path
                  key={a + "-" + b}
                  d={`M${start.x},${start.y} Q${(start.x + end.x) / 2},${(start.y + end.y) / 2 - 5} ${end.x},${end.y}`}
                  vectorEffect="non-scaling-stroke"
                  className={highlight ? "lit" : active ? "dim" : ""}
                />
              );
            })}
          </svg>
          {nodes.map((node, index) => {
            const point = points[index]!;
            return (
              <button
                key={node.id}
                type="button"
                className={overview ? "star-node galaxy" : "star-node planet"}
                style={{
                  left: point.x + "%",
                  top: point.y + "%",
                  ...starStyle(node.id, node.size),
                }}
                aria-label={node.name}
                title={node.name}
                aria-pressed={overview ? undefined : selected === node.id}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") setHovered(node.id);
                }}
                onPointerLeave={() => setHovered(undefined)}
                onFocus={() => setHovered(node.id)}
                onBlur={() => setHovered(undefined)}
                onClick={() => onSelect(node.id)}
              >
                <span lang={overview ? undefined : "zh-Hans"}>
                  {/* 总图用简短朝代名并附书家数；近景显示完整姓名。 */}
                  {overview ? (t.starShortNames[node.id] ?? node.name) : node.name}
                  {overview && <small>{node.size}</small>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <footer>
        <span className="font-kai">
          {zoom > 1 ? t.starDrag : overview ? t.starGuide : t.starSelect}
        </span>
        <div>
          {/* 缩放范围 1–2.5，每次 0.5；平面按百分比放大后由 .star-viewport 滚动。 */}
          <button
            type="button"
            aria-label={t.starZoomOut}
            disabled={zoom === 1}
            onClick={() => setZoom(zoom - 0.5)}
          >
            −
          </button>
          <button type="button" aria-label={t.starReset} onClick={() => setZoom(1)}>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="19"
              height="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <circle cx="12" cy="12" r="7.6" />
              <circle cx="12" cy="12" r="2" />
              <path d="M12 1v5m0 12v5M1 12h5m12 0h5" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={t.starZoomIn}
            disabled={zoom === 2.5}
            onClick={() => setZoom(zoom + 0.5)}
          >
            +
          </button>
        </div>
      </footer>
    </div>
  );
}
