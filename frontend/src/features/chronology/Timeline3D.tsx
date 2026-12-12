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
import { FrameRateMonitor, startFpsProbe, type FrameStats, type FpsProbeHandle } from "./fps";
import {
  beginGesture,
  cancelGesture,
  createGesture,
  endGesture,
  moveGesture,
  type GestureState,
} from "./gesture";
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
  /** 旋转后的绝对角度（弧度）；页面不写 URL（T10/T19）。 */
  onRotationChange?: (angle: number) => void;
  /** 入口探测或拖动采样的帧率统计，供 T56 记录。 */
  onFrameStats?: (stats: FrameStats) => void;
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
  onRotationChange,
  onFrameStats,
  createCanvas,
  measureText,
}: Timeline3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TimelineScene | null>(null);
  const labelsRef = useRef<TimelineLabels | null>(null);
  const callbacks = useRef({
    onReady,
    onFailure,
    onSelectWork,
    onRotationChange,
    onFrameStats,
  });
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
    callbacks.current = {
      onReady,
      onFailure,
      onSelectWork,
      onRotationChange,
      onFrameStats,
    };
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
    let gesture: GestureState = createGesture();
    let captured = false;

    const fail = (code: string) => {
      callbacks.current.onFailure?.(new Error(code));
    };
    const monitor = new FrameRateMonitor();
    let dragRaf: number | null = null;
    let pendingRotation: number | null = null;

    const renderDragFrame = (time: number) => {
      dragRaf = null;
      if (pendingRotation !== null) {
        labels!.setRotation(pendingRotation);
        scene!.setRotation(pendingRotation);
        pendingRotation = null;
      } else {
        scene!.render();
      }
      if (monitor.isDegraded) return;
      monitor.record(time);
      if (monitor.isDegraded) fail("low-fps");
    };

    const requestDragFrame = () => {
      if (dragRaf === null) {
        dragRaf = requestAnimationFrame(renderDragFrame);
      }
    };

    // T56 入口探测：连续 3 秒；低于 24 FPS 只回退一次，不自动重试。
    let probe: FpsProbeHandle | null = null;
    let probeCompleted = false;
    const startProbe = () => {
      probe = startFpsProbe({
        requestFrame: (callback) => requestAnimationFrame(callback),
        cancelFrame: (handle) => cancelAnimationFrame(handle),
        onFrame: () => scene!.render(),
        onStats: (stats) => {
          probeCompleted = true;
          callbacks.current.onFrameStats?.(stats);
        },
        onDegrade: () => {
          probeCompleted = true;
          fail("low-fps");
        },
      });
    };
    startProbe();

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        probe?.cancel();
        probe = null;
        monitor.pause();
        if (dragRaf !== null) {
          cancelAnimationFrame(dragRaf);
          dragRaf = null;
        }
      } else if (!probeCompleted && probe === null) {
        // 页面重新可见时继续未完成的入口探测；已完成则不自动重跑。
        startProbe();
      } else {
        scene!.render();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      fail("context-lost");
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);

    const pickAt = (clientX: number, clientY: number): string | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      scene!.camera.updateMatrixWorld(true);
      scene!.cylinderGroup.updateMatrixWorld(true);
      const ndc = new Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, scene!.camera);
      return labels!.pick(raycaster, scene!.cylinderMesh);
    };

    const releaseCapture = (pointerId: number) => {
      if (!captured) return;
      captured = false;
      try {
        canvas.releasePointerCapture?.(pointerId);
      } catch {
        // 指针已失效时忽略；状态已复位。
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.isPrimary === false) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      gesture = beginGesture(gesture, {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        isPrimary: true,
        button: event.button,
      });
      if (gesture.phase === "pending") {
        // 每次新拖动从干净的 3s 窗口开始，空闲间隔不计入 FPS。
        monitor.reset();
      }
      if (gesture.phase === "pending" && event.pointerType !== "touch") {
        // 鼠标在按下时立即捕获，避免移出画布后丢失 pointerup。
        try {
          canvas.setPointerCapture?.(event.pointerId);
          captured = true;
        } catch {
          captured = false;
        }
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (gesture.pointerId === null || event.pointerId !== gesture.pointerId) {
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const width = rect.width > 0 ? rect.width : canvas.clientWidth || 1;
      const result = moveGesture(gesture, {
        x: event.clientX,
        y: event.clientY,
        width,
      });
      gesture = result.state;
      if (result.capture && !captured) {
        try {
          canvas.setPointerCapture?.(event.pointerId);
          captured = true;
        } catch {
          captured = false;
        }
      }
      if (result.rotation !== null) {
        // 旋转/标签重建合并到下一帧，避免每次 pointermove 都重建几何。
        pendingRotation = result.rotation;
        requestDragFrame();
        callbacks.current.onRotationChange?.(result.rotation);
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (gesture.pointerId === null || event.pointerId !== gesture.pointerId) {
        return;
      }
      const result = endGesture(gesture);
      gesture = result.state;
      monitor.pause();
      releaseCapture(event.pointerId);
      if (result.click) {
        const workId = pickAt(result.click.x, result.click.y);
        if (workId) callbacks.current.onSelectWork?.(workId);
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      if (gesture.pointerId !== null && event.pointerId === gesture.pointerId) {
        gesture = cancelGesture(gesture);
        monitor.pause();
        releaseCapture(event.pointerId);
      }
    };

    const handleLostCapture = () => {
      gesture = cancelGesture(gesture);
      monitor.pause();
      captured = false;
    };

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointercancel", handlePointerCancel);
    canvas.addEventListener("lostpointercapture", handleLostCapture);
    // 指针在画布外释放时也要复位，避免手势锁死。
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    callbacks.current.onReady?.();

    return () => {
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointercancel", handlePointerCancel);
      canvas.removeEventListener("lostpointercapture", handleLostCapture);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      document.removeEventListener("visibilitychange", handleVisibility);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      probe?.cancel();
      probe = null;
      monitor.pause();
      if (dragRaf !== null) {
        cancelAnimationFrame(dragRaf);
        dragRaf = null;
      }
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      labels?.dispose();
      scene?.dispose();
      labelsRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    try {
      labelsRef.current?.update({
        markers: numericMarkers(works, timelineWindow),
        window: timelineWindow,
        theme: readTimelineTheme(),
        locale,
      });
      // 场景更新会立即绘制，先换好标签，避免异步数据到达后停在旧帧。
      sceneRef.current?.update({
        window: timelineWindow,
        dynasties,
        locale,
        theme: readTimelineTheme(),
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
