import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PersonRelation, PersonSummary } from "../../api/client";
import { usePersonRelations } from "../../api/queries";
import { useLocale } from "../../i18n/use-locale";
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
  const { t } = useLocale();
  const relations = usePersonRelations();
  const focused = group ?? (searching && groups.length === 1 ? groups[0] : undefined);
  const selected = focused?.people.find((item) => item.id === selectedId);
  const nodes = useMemo(
    () =>
      focused
        ? focused.people.map((person) => ({
            id: person.id,
            name: person.title_zh,
            size: 0,
          }))
        : groups.map((item) => ({
            id: item.key,
            name: item.dynastyName ?? t.periodUnknownLabel,
            size: item.people.length,
          })),
    [groups, focused, t]
  );
  const edges = connections(focused ? [focused] : groups, relations.data ?? [], !focused);
  const title = focused ? (focused.dynastyName ?? t.periodUnknownLabel) : t.starOverview;
  return (
    <section className="star-atlas atlas-sheet" aria-label={t.starMap}>
      <StarField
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
  const [narrow, setNarrow] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [hovered, setHovered] = useState<string>();
  const points = useMemo(
    () => starPositions(nodes.length, overview, narrow),
    [nodes.length, narrow, overview]
  );
  const active = hovered ?? selected;
  const rows = Math.ceil(nodes.length / (narrow ? 3 : 6));

  useLayoutEffect(() => {
    const box = viewport.current!;
    const sky = canvas.current!;
    const render = () => {
      const compact = box.clientWidth < 600;
      if (compact !== narrow) {
        setNarrow(compact);
        return;
      }
      // 用实际缩放后的尺寸定位，避免样式变化生效前读到旧宽度。
      const index = nodes.findIndex((node) => node.id === selected);
      const center = points[index] ?? { x: 50, y: 50 };
      box.scrollLeft = (box.scrollWidth * center.x) / 100 - box.clientWidth / 2;
      box.scrollTop = (box.scrollHeight * center.y) / 100 - box.clientHeight / 2;
      drawSky(sky);
    };
    if (typeof ResizeObserver === "undefined") {
      render();
      return;
    }
    const observer = new ResizeObserver(render);
    observer.observe(sky);
    return () => observer.disconnect();
  }, [points, overview, nodes, narrow, selected]);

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
          if (!origin.moving && Math.hypot(dx, dy) < 5) return;
          origin.moving = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.scrollTo(origin.left - dx, origin.top - dy);
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClickCapture={(event) => {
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
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            {edges.map(([a, b]) => {
              const start = points[a]!,
                end = points[b]!;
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
