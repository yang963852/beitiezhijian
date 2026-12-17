import { useEffect, useMemo, useRef, useState } from "react";
import type { Dynasty, WorkSummary } from "../../api/client";
import type { Theme } from "../../theme/use-theme";
import { useLocale } from "../../i18n/use-locale";
import { FrameRateMonitor } from "./fps";
import { beginGesture, cancelGesture, createGesture, endGesture, moveGesture } from "./gesture";
import { mountTree, treeHeight } from "./scene";
import { readTimelineTheme } from "./theme";
import { branchesFor, formatAxisYear, type TreePosition } from "./timeline-data";
import { BranchReader } from "./BranchReader";
import "./tree.css";

interface Props {
  dynasties: Dynasty[];
  works: WorkSummary[];
  theme: Theme;
  initialPosition?: TreePosition;
  onRemember: (id: string, position: TreePosition) => void;
  onFailure: (reason: string) => void;
}

export default function Timeline3D({
  dynasties,
  works,
  theme,
  initialPosition,
  onRemember,
  onFailure,
}: Props) {
  const { locale, t } = useLocale();
  const branches = useMemo(() => branchesFor(dynasties, works), [dynasties, works]);
  const [restore, setRestore] = useState(initialPosition);
  const [rotation, setRotation] = useState(initialPosition?.angle ?? 0);
  const [selected, setSelected] = useState(initialPosition?.dynastyId);
  const branch = branches.find((b) => b.dynasty.id === selected);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof mountTree> | null>(null);
  const gesture = useRef(createGesture(initialPosition?.angle));
  const lastBranch = useRef(initialPosition?.dynastyId);
  const monitor = useRef(new FrameRateMonitor());
  const dragged = useRef(false);

  useEffect(() => {
    const node = host.current;
    if (!node || branch) return;
    let tree: ReturnType<typeof mountTree>;
    try {
      tree = mountTree(node, branches, readTimelineTheme(), gesture.current.angle);
    } catch (error) {
      onFailure(String(error));
      return;
    }
    scene.current = tree;
    const lost = (e: Event) => {
      e.preventDefault();
      onFailure("context-lost");
    };
    tree.canvas.addEventListener("webglcontextlost", lost);
    if (lastBranch.current) {
      const index = branches.findIndex((b) => b.dynasty.id === lastBranch.current);
      node.querySelectorAll("button")[index]?.focus();
    }
    return () => {
      tree.canvas.removeEventListener("webglcontextlost", lost);
      tree.dispose();
      scene.current = null;
      node.classList.remove("approaching");
    };
  }, [branch, branches, theme, onFailure]);

  function approach(index: number) {
    const node = host.current;
    if (!node || !scene.current || node.classList.contains("approaching")) return;
    node.classList.add("approaching");
    scene.current.approach(index, () => {
      setRotation(gesture.current.angle);
      lastBranch.current = branches[index].dynasty.id;
      setSelected(lastBranch.current);
    });
  }

  if (branch)
    return (
      <BranchReader
        branch={branch}
        angle={rotation}
        initialPosition={restore}
        onRemember={onRemember}
        onBack={() => {
          setRestore(undefined);
          setSelected(undefined);
        }}
      />
    );

  return (
    <section className="dynasty-tree atlas-sheet" aria-label={t.chronology3DLabel}>
      <header className="atlas-heading">
        <h2 className="font-zh">{t.chronologyView3D}</h2>
        <p className="font-kai">{t.chronologyTreeHint}</p>
      </header>
      <div
        className="tree-stage"
        ref={host}
        style={{ height: treeHeight(branches.length) }}
        onPointerDown={(event) => {
          dragged.current = false;
          gesture.current = beginGesture(gesture.current, {
            pointerId: event.pointerId,
            isPrimary: event.isPrimary,
            button: event.button,
            x: event.clientX,
            y: event.clientY,
          });
        }}
        onPointerMove={(event) => {
          if (gesture.current.pointerId !== event.pointerId) return;
          const result = moveGesture(gesture.current, {
            x: event.clientX,
            y: event.clientY,
            width: event.currentTarget.clientWidth,
          });
          gesture.current = result.state;
          if (result.capture) event.currentTarget.setPointerCapture(event.pointerId);
          if (result.rotation !== null) {
            dragged.current = true;
            scene.current?.rotate(result.rotation);
            monitor.current.record(performance.now());
            if (monitor.current.isDegraded) onFailure("low-fps");
          }
        }}
        onPointerUp={(event) => {
          if (gesture.current.pointerId !== event.pointerId) return;
          gesture.current = endGesture(gesture.current).state;
          monitor.current.pause();
        }}
        onPointerCancel={() => {
          gesture.current = cancelGesture(gesture.current);
        }}
        onLostPointerCapture={() => {
          gesture.current = cancelGesture(gesture.current);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          gesture.current = createGesture(
            gesture.current.angle + (event.key === "ArrowLeft" ? -0.22 : 0.22)
          );
          scene.current?.rotate(gesture.current.angle);
        }}
      >
        {branches.map(({ dynasty: d, works: items }, i) => {
          const name = locale === "zh" ? d.zh : d.en;
          const years =
            formatAxisYear(d.start_year, locale) +
            "–" +
            (d.end_year == null ? t.chronologyPresent : formatAxisYear(d.end_year, locale));
          // 同属公元前的英文区间只在末尾标 BCE，跨纪元区间保留起年的标记。
          const caption =
            locale === "zh"
              ? years.replaceAll("公元前 ", "前")
              : d.end_year != null && d.end_year < 0
                ? years.replace(" BCE–", "–")
                : years;
          return (
            <button
              type="button"
              key={d.id}
              aria-label={name + " " + years + " · " + t.chronologyGroupCount(items.length)}
              title={name + " " + years}
              onClick={(event) => {
                if (!event.detail || !dragged.current) approach(i);
              }}
            >
              <span className="font-zh">{name}</span>
              <small className="font-kai">
                {caption}
                <span className="tree-count"> · {t.chronologyGroupCount(items.length)}</span>
              </small>
            </button>
          );
        })}
      </div>
    </section>
  );
}
