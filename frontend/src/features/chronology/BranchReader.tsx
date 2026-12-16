import { useLayoutEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../../i18n/use-locale";
import { formatCompositionDate } from "../../lib/dates";
import { branchLayout, formatAxisYear, type Branch, type TreePosition } from "./timeline-data";

interface Props {
  branch: Branch;
  angle: number;
  initialPosition?: TreePosition;
  onRemember: (id: string, position: TreePosition) => void;
  onBack: () => void;
}

export function BranchReader({ branch, angle, initialPosition, onRemember, onBack }: Props) {
  const { locale, t } = useLocale();
  const { dynasty } = branch;
  const name = locale === "zh" ? dynasty.zh : dynasty.en;
  const layout = useMemo(() => branchLayout(branch, new Date().getFullYear()), [branch]);
  const scroller = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLAnchorElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const { axisEnd, width, divider, hasPending } = layout;
  const restoring = initialPosition?.dynastyId === dynasty.id ? initialPosition : undefined;
  useLayoutEffect(() => {
    // 只有待考作品或最早作品较晚时，窄屏也能直接读到第一枚题签。
    const pane = scroller.current;
    if (pane) {
      const first = layout.twigs[0]?.x ?? 0;
      pane.scrollLeft = restoring?.left ?? Math.max(0, first - pane.clientWidth / 2);
    }
    const target = previous.current ?? back.current;
    target?.focus({ preventScroll: true });
    back.current?.closest("section")?.scrollIntoView?.({ block: "nearest" });
  }, [restoring, layout]);

  function pan(direction: number) {
    const el = scroller.current;
    if (!el) return;
    el.scrollBy({
      left: direction * el.clientWidth * 0.78,
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  return (
    <section
      className="tree-closeup atlas-sheet"
      aria-label={name}
      onKeyDown={(e) => {
        if (e.key === "Escape") onBack();
      }}
    >
      <header>
        <button type="button" className="font-kai" ref={back} onClick={onBack}>
          ‹ {t.chronologyBackToTree}
        </button>
        <h2 className="font-zh">
          {name}{" "}
          <small>
            {formatAxisYear(dynasty.start_year, locale)}–
            {dynasty.end_year == null
              ? t.chronologyPresent
              : formatAxisYear(dynasty.end_year, locale)}
          </small>
        </h2>
        <span className="font-kai">{t.chronologyGroupCount(branch.works.length)}</span>
      </header>
      {branch.works.length === 0 ? (
        <p className="tree-hint">{t.chronologyEmptyBranch}</p>
      ) : (
        <>
          <div
            className="tree-pan"
            ref={scroller}
            tabIndex={0}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse" && e.button === 0)
                drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft };
            }}
            onPointerMove={(e) => {
              if (!drag.current || !(e.buttons & 1)) return;
              const dx = e.clientX - drag.current.x;
              if (Math.abs(dx) < 5 && !e.currentTarget.hasPointerCapture(e.pointerId)) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              e.currentTarget.scrollLeft = drag.current.left - dx;
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          >
            <div className="branch-paper" style={{ width }}>
              <svg aria-hidden="true" width={width} height="410" fill="currentColor">
                <path d={`M0 192 Q140 201 ${axisEnd + 42} 203 Q275 208 0 216Z`} />
                <g fill="none" stroke="var(--color-canvas)" opacity=".45">
                  <path d={`M0 196 Q210 204 ${axisEnd} 203 M0 210 Q190 202 ${axisEnd} 204`} />
                </g>
                {hasPending && (
                  <g>
                    <path
                      d={`M${divider} 204 H${width - 36}`}
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeDasharray="5 4"
                    />
                    <text x={divider + 14} y="236">
                      {t.chronologyUndated}
                    </text>
                  </g>
                )}
                {layout.twigs.map(({ work, root, x, side }) => (
                  <g key={work.id}>
                    <path
                      d={`M${root} 204 C${root + 4} ${204 + side * 47} ${x} ${204 + side * 60} ${x} ${204 + side * 102}`}
                      stroke="currentColor"
                      strokeWidth="1.8"
                      fill="none"
                    />
                    <g transform={`translate(${x} ${204 + side * 102}) scale(1 ${-side})`}>
                      <path
                        d="M0 27Q4 13 21 14Q16 25 0 27M0 38Q-11 36-15 25Q-4 26 0 38"
                        fill="var(--atlas-jade)"
                      />
                      <circle
                        r="5"
                        fill="var(--color-accent)"
                        stroke="var(--color-reading-paper)"
                        strokeWidth="2"
                      />
                    </g>
                  </g>
                ))}
                {layout.ticks.map(({ year, x }) => (
                  <g key={year} transform={`translate(${x} 204)`}>
                    <path d="M0 -14 V13" stroke="var(--color-accent)" strokeWidth="1.6" />
                    <text
                      textAnchor="middle"
                      y="37"
                      stroke="var(--color-canvas)"
                      strokeWidth="5"
                      paintOrder="stroke"
                    >
                      {formatAxisYear(year, locale)}
                    </text>
                  </g>
                ))}
              </svg>
              {layout.twigs.map(({ work, x, side }) => {
                const title = (locale === "en" && work.title_en) || work.title_zh;
                const fullDate = formatCompositionDate(
                  { era: name, ...work.composition_date },
                  locale,
                  work.chronology
                );
                const date = work.chronology
                  ? formatCompositionDate(
                      {
                        era: name,
                        certainty: work.composition_date?.certainty,
                        meaning: work.composition_date?.meaning,
                      },
                      locale,
                      work.chronology
                    )
                  : fullDate;
                return (
                  <Link
                    key={work.id}
                    to={"/works/" + work.id}
                    draggable={false}
                    ref={restoring?.workId === work.id ? previous : undefined}
                    className="twig-link"
                    style={{ left: x, ...(side === 1 ? { top: 315 } : { bottom: 315 }) }}
                    title={title + " · " + fullDate}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
                        return;
                      onRemember(work.id, {
                        angle,
                        dynastyId: dynasty.id,
                        left: scroller.current?.scrollLeft ?? 0,
                        workId: work.id,
                      });
                    }}
                  >
                    <span className="font-zh">{title}</span>
                    <small className="font-kai">{date}</small>
                  </Link>
                );
              })}
            </div>
          </div>
          <footer className="font-kai">
            <button type="button" aria-label={t.chronologyEarlier} onClick={() => pan(-1)}>
              ←
            </button>
            <span>{t.chronologyBranchHint}</span>
            <button type="button" aria-label={t.chronologyLater} onClick={() => pan(1)}>
              →
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
