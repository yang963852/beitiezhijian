/**
 * 三维编年 React 容器（T53/T54）：只在页面进入三维模式时被动态 import。
 *
 * 本组件负责挂载/尺寸/主题/标签与拾取接线；请求、URL 与视图切换由页面
 * 负责（T11 事件边界）。场景失败时通过 onFailure 通知页面回退二维列表。
 */

import { useEffect, useRef } from "react";
import { Raycaster, Vector2 } from "three";
import type { Dynasty, WorkSummary } from "../../api/client";
import type { Locale } from "../../i18n/use-locale";
import type { Theme } from "../../theme/use-theme";
import type { MeasureText } from "./label-atlas";
import { TimelineLabels } from "./labels";
import { TimelineScene } from "./scene";
import { readTimelineTheme } from "./theme";
import { numericMarkers, type TimelineWindow } from "./timeline-data";

export interface Timeline3DProps {
  window: TimelineWindow;
  dynasties: Dynasty[];
  /** 当前窗口内的作品；dynasty/unknown 不会进入轴。 */
  works: WorkSummary[];
  locale: Locale;
  theme: Theme;
  /** 画布的无障碍名称；二维列表仍是完整的等效阅读路径。 */
  label: string;
  onReady?: () => void;
  onFailure?: (error: Error) => void;
  onSelectWork?: (workId: string) => void;
  /** 测试注入 2D canvas；浏览器默认 document.createElement。 */
  createCanvas?: () => HTMLCanvasElement;
  /** 测试注入文字测量。 */
  measureText?: MeasureText;
}

export function Timeline3D({
  window: timelineWindow,
  dynasties,
  works,
  locale,
  theme,
  label,
  onReady,
  onFailure,
  onSelectWork,
  createCanvas,
  measureText,
}: Timeline3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TimelineScene | null>(null);
  const labelsRef = useRef<TimelineLabels | null>(null);
  const callbacks = useRef({ onReady, onFailure, onSelectWork });
  const initial = useRef({
    window: timelineWindow,
    dynasties,
    works,
    locale,
    createCanvas,
    measureText,
  });

  // 在 effect 中更新 ref，避免渲染期间写 ref（react-hooks/refs）。
  // 这两个 effect 声明在挂载 effect 之前，首次挂载时先于场景创建执行。
  useEffect(() => {
    callbacks.current = { onReady, onFailure, onSelectWork };
  });
  useEffect(() => {
    initial.current = {
      window: timelineWindow,
      dynasties,
      works,
      locale,
      createCanvas,
      measureText,
    };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let scene: TimelineScene | null = null;
    let labels: TimelineLabels | null = null;
    try {
      const start = initial.current;
      scene = new TimelineScene({
        container,
        window: start.window,
        dynasties: start.dynasties,
        theme: readTimelineTheme(),
        locale: start.locale,
        createCanvas: start.createCanvas,
      });
      labels = new TimelineLabels({
        parent: scene.cylinderGroup,
        markers: numericMarkers(start.works, start.window),
        window: start.window,
        theme: readTimelineTheme(),
        locale: start.locale,
        createCanvas: start.createCanvas,
        measureText: start.measureText,
      });
    } catch (error) {
      labels?.dispose();
      scene?.dispose();
      callbacks.current.onFailure?.(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    sceneRef.current = scene;
    labelsRef.current = labels;

    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width > 0 && height > 0) scene?.resize(width, height);
    };
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(resize);
      observer.observe(container);
    }
    window.addEventListener("resize", resize);
    resize();
    scene.render();

    const raycaster = new Raycaster();
    const canvas = scene.renderer.domElement;
    const handleClick = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const ndc = new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, scene!.camera);
      const workId = labels!.pick(raycaster, scene!.cylinderMesh);
      if (workId) callbacks.current.onSelectWork?.(workId);
    };
    canvas.addEventListener("click", handleClick);
    callbacks.current.onReady?.();

    return () => {
      canvas.removeEventListener("click", handleClick);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      labels?.dispose();
      scene?.dispose();
      labelsRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.update({
      window: timelineWindow,
      dynasties,
      locale,
      theme: readTimelineTheme(),
    });
    try {
      labelsRef.current?.update({
        markers: numericMarkers(works, timelineWindow),
        window: timelineWindow,
        theme: readTimelineTheme(),
        locale,
      });
    } catch (error) {
      callbacks.current.onFailure?.(error instanceof Error ? error : new Error(String(error)));
    }
  }, [timelineWindow, dynasties, works, locale, theme]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      data-testid="timeline-3d"
      role="img"
      aria-label={label}
    />
  );
}

export default Timeline3D;
