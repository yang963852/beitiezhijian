/**
 * 三维编年 React 容器（T53）：只在页面进入三维模式时被动态 import。
 *
 * 本组件只负责挂载/尺寸/主题与生命周期接线；请求、URL 与视图切换由页面
 * 负责（T11 事件边界）。场景失败时通过 onFailure 通知页面回退二维列表。
 */

import { useEffect, useRef } from "react";
import type { Dynasty } from "../../api/client";
import type { Locale } from "../../i18n/use-locale";
import type { Theme } from "../../theme/use-theme";
import { TimelineScene } from "./scene";
import { readTimelineTheme } from "./theme";
import type { TimelineWindow } from "./timeline-data";

export interface Timeline3DProps {
  window: TimelineWindow;
  dynasties: Dynasty[];
  locale: Locale;
  theme: Theme;
  /** 画布的无障碍名称；二维列表仍是完整的等效阅读路径。 */
  label: string;
  onReady?: () => void;
  onFailure?: (error: Error) => void;
}

export function Timeline3D({
  window: timelineWindow,
  dynasties,
  locale,
  theme,
  label,
  onReady,
  onFailure,
}: Timeline3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TimelineScene | null>(null);
  const callbacks = useRef({ onReady, onFailure });
  const initial = useRef({ window: timelineWindow, dynasties, locale });

  // 在 effect 中更新 ref，避免渲染期间写 ref（react-hooks/refs）。
  // 这两个 effect 声明在挂载 effect 之前，首次挂载时先于场景创建执行。
  useEffect(() => {
    callbacks.current = { onReady, onFailure };
  });
  useEffect(() => {
    initial.current = { window: timelineWindow, dynasties, locale };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let scene: TimelineScene | null = null;
    try {
      const start = initial.current;
      scene = new TimelineScene({
        container,
        window: start.window,
        dynasties: start.dynasties,
        theme: readTimelineTheme(),
        locale: start.locale,
      });
    } catch (error) {
      callbacks.current.onFailure?.(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    sceneRef.current = scene;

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
    callbacks.current.onReady?.();

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      scene?.dispose();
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
  }, [timelineWindow, dynasties, locale, theme]);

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
