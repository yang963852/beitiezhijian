/**
 * 编年三维朝代树（T19）：WebGL 画布绘制朝代枝干，DOM 按钮作为可访问的枝梢入口。
 *
 * 总览时拖动或左右方向键旋转树；点选朝代后播放趋近动画并切换到近景时间轴
 * （BranchReader），返回时恢复原角度与上次朝代的焦点。近景打开期间主动卸载
 * Three.js 场景，避免隐藏的 WebGL 上下文继续占帧。
 *
 * 降级约定（T56）：挂载失败、WebGL context 丢失或拖动时持续低帧率都只回调
 * onFailure，由 CataloguePage 决定回退到二维列表，这里不自行兜底。
 */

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
  // 朝代按 sort_order 排列，空朝代也保留按钮，保证图录结构稳定。
  const branches = useMemo(() => branchesFor(dynasties, works), [dynasties, works]);
  // restore 只用于从作品详情返回时恢复近景；rotation 是当前树的总旋转角。
  const [restore, setRestore] = useState(initialPosition);
  const [rotation, setRotation] = useState(initialPosition?.angle ?? 0);
  const [selected, setSelected] = useState(initialPosition?.dynastyId);
  const branch = branches.find((b) => b.dynasty.id === selected);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof mountTree> | null>(null);
  const gesture = useRef(createGesture(initialPosition?.angle));
  const lastBranch = useRef(initialPosition?.dynastyId);
  const monitor = useRef(new FrameRateMonitor());
  // 标记本次指针序列是否真的旋转过，用来吞掉拖动结束后浏览器补发的 click。
  const dragged = useRef(false);

  useEffect(() => {
    const node = host.current;
    // 近景打开时卸载画布；branches/theme 变化时清理旧场景再重建。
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
    // 从近景返回时把焦点还给刚才的朝代按钮；直接刷新则无 lastBranch。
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
    // approaching 类屏蔽动画期间的重复点击与指针事件，动画结束才切换近景。
    node.classList.add("approaching");
    scene.current.approach(index, () => {
      setRotation(gesture.current.angle);
      lastBranch.current = branches[index].dynasty.id;
      setSelected(lastBranch.current);
    });
  }

  // 近景复用同一份 branches；返回时清空恢复位置，但保留当前角度。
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
            // 只在真实旋转帧采样；空闲停顿由 FrameRateMonitor 的间隔规则排除。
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
          // 键盘按固定步长旋转树干，保证不使用指针也能浏览整棵树。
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
                // 键盘触发（detail=0）始终进入；鼠标/触摸拖动后的补发 click 不进入。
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
