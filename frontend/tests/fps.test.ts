/**
 * 帧率采样（T56）：入口 3 秒探测、低帧只触发一次、空闲无帧不误判。
 */

import { describe, expect, it, vi } from "vitest";
import {
  FrameRateMonitor,
  MIN_FPS,
  startFpsProbe,
  type FrameStats,
} from "../src/features/chronology/fps";

function fakeScheduler() {
  let nextId = 1;
  const queue = new Map<number, (time: number) => void>();
  return {
    requestFrame(callback: (time: number) => void) {
      const id = nextId;
      nextId += 1;
      queue.set(id, callback);
      return id;
    },
    cancelFrame(id: number) {
      queue.delete(id);
    },
    run(time: number) {
      const callbacks = [...queue.values()];
      queue.clear();
      for (const callback of callbacks) callback(time);
    },
    pending() {
      return queue.size;
    },
  };
}

function runProbe(stepMs: number) {
  const scheduler = fakeScheduler();
  const stats: FrameStats[] = [];
  const degraded: FrameStats[] = [];
  const handle = startFpsProbe({
    requestFrame: scheduler.requestFrame,
    cancelFrame: scheduler.cancelFrame,
    onFrame: () => {},
    onStats: (value) => stats.push(value),
    onDegrade: (value) => degraded.push(value),
  });
  let time = 0;
  while (scheduler.pending() > 0 && time <= 5000) {
    scheduler.run(time);
    time += stepMs;
  }
  return { handle, stats, degraded, scheduler };
}

describe("startFpsProbe", () => {
  it("passes a 60 FPS probe and reports stats once", () => {
    const result = runProbe(16);
    expect(result.stats).toHaveLength(1);
    expect(result.degraded).toHaveLength(0);
    expect(result.stats[0].fps).toBeGreaterThan(MIN_FPS);
    expect(result.stats[0].spanMs).toBeGreaterThanOrEqual(3000);
    expect(result.scheduler.pending()).toBe(0);
  });

  it("degrades once for a sustained low frame rate", () => {
    const result = runProbe(300);
    expect(result.stats).toHaveLength(1);
    expect(result.degraded).toHaveLength(1);
    expect(result.degraded[0].fps).toBeLessThan(MIN_FPS);
    expect(result.scheduler.pending()).toBe(0);
  });

  it("cancels a pending probe without reporting", () => {
    const scheduler = fakeScheduler();
    const stats = vi.fn();
    const handle = startFpsProbe({
      requestFrame: scheduler.requestFrame,
      cancelFrame: scheduler.cancelFrame,
      onFrame: () => {},
      onStats: stats,
    });
    scheduler.run(0);
    scheduler.run(16);
    expect(scheduler.pending()).toBe(1);
    handle.cancel();
    expect(scheduler.pending()).toBe(0);
    expect(stats).not.toHaveBeenCalled();
  });
});

describe("FrameRateMonitor", () => {
  it("ignores short windows and idle gaps, then degrades once", () => {
    const monitor = new FrameRateMonitor();
    expect(monitor.record(0)).toBeNull();
    expect(monitor.record(16)).toBeNull();
    // 空闲 10 秒后恢复：旧样本被丢弃，不会把空闲算进 FPS。
    expect(monitor.record(10000)).toBeNull();
    monitor.pause();
    for (let index = 0; index <= 10; index += 1) {
      const stats = monitor.record(20000 + index * 300);
      if (index < 10) expect(stats).toBeNull();
    }
    expect(monitor.isDegraded).toBe(true);
    expect(monitor.record(25000)).toBeNull();
  });

  it("passes a healthy rolling window", () => {
    const monitor = new FrameRateMonitor();
    let stats = null;
    for (let index = 0; index <= 190; index += 1) {
      stats = monitor.record(index * 16);
    }
    expect(stats).not.toBeNull();
    expect(stats!.fps).toBeGreaterThan(MIN_FPS);
    expect(monitor.isDegraded).toBe(false);
  });
});
