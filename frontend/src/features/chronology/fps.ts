/**
 * 帧率采样（T56）：只统计实际渲染的帧，空闲无帧永不判低帧。
 *
 * - 入口探测：连续渲染 durationMs（默认 3s），按
 *   fps = (frames-1) * 1000 / span 计算；<24 触发一次降级。
 * - 拖动采样：FrameRateMonitor 维护 3s 滚动窗口；暂停时清空样本，
 *   避免手指停顿或页面隐藏把空闲时间算进 FPS。
 */

export interface FrameStats {
  fps: number;
  frames: number;
  spanMs: number;
}

export const FPS_WINDOW_MS = 3000;
export const MIN_FPS = 24;
/** 超过该间隔视为空闲/暂停，丢弃旧样本；低于该值的慢帧仍计入降级。 */
export const IDLE_GAP_MS = 1000;

export class FrameRateMonitor {
  private samples: number[] = [];
  private degraded = false;

  constructor(
    private readonly windowMs: number = FPS_WINDOW_MS,
    private readonly minFps: number = MIN_FPS
  ) {}

  /** 记录一帧；窗口满且样本足够时返回统计，低于阈值只触发一次。 */
  record(time: number): FrameStats | null {
    if (this.degraded) return null;
    const previous = this.samples[this.samples.length - 1];
    if (previous !== undefined && time - previous > IDLE_GAP_MS) {
      // 手指停顿/页面隐藏造成的长间隔不进入 FPS；3–24 FPS 的慢帧仍计入。
      this.samples = [];
    }
    this.samples.push(time);
    if (this.samples.length < 2) return null;
    const first = this.samples[0];
    const span = time - first;
    if (span < this.windowMs) return null;
    const frames = this.samples.length;
    const fps = ((frames - 1) * 1000) / span;
    // 先评估完整窗口，再为下一次调用裁剪到滚动窗口，避免离散采样
    // 永远差一帧而达不到 windowMs。
    const cutoff = time - this.windowMs;
    while (this.samples.length > 0 && this.samples[0] < cutoff) {
      this.samples.shift();
    }
    if (fps < this.minFps) {
      this.degraded = true;
    }
    return { fps, frames, spanMs: span };
  }

  pause(): void {
    this.samples = [];
  }

  reset(): void {
    this.samples = [];
    this.degraded = false;
  }

  get isDegraded(): boolean {
    return this.degraded;
  }
}

export interface FpsProbeOptions {
  requestFrame: (callback: (time: number) => void) => number;
  cancelFrame: (handle: number) => void;
  /** 每帧渲染一次；不得抛错。 */
  onFrame: () => void;
  onStats?: (stats: FrameStats) => void;
  onDegrade?: (stats: FrameStats) => void;
  durationMs?: number;
  minFps?: number;
}

export interface FpsProbeHandle {
  cancel(): void;
}

/**
 * 入口连续探测。只由用户进入三维触发；降级后不自动重试。
 * 测试可注入 requestFrame/cancelFrame 驱动假时钟。
 */
export function startFpsProbe(options: FpsProbeOptions): FpsProbeHandle {
  const duration = options.durationMs ?? FPS_WINDOW_MS;
  const minFps = options.minFps ?? MIN_FPS;
  let cancelled = false;
  let handle: number | null = null;
  let start: number | null = null;
  let last = 0;
  let frames = 0;

  const tick = (time: number) => {
    if (cancelled) return;
    options.onFrame();
    frames += 1;
    if (start === null) start = time;
    last = time;

    if (time - start >= duration) {
      const span = last - start;
      const fps = frames > 1 && span > 0 ? ((frames - 1) * 1000) / span : 0;
      const stats = { fps, frames, spanMs: span };
      options.onStats?.(stats);
      if (fps < minFps) options.onDegrade?.(stats);
      handle = null;
      return;
    }
    handle = options.requestFrame(tick);
  };

  handle = options.requestFrame(tick);
  return {
    cancel() {
      cancelled = true;
      if (handle !== null) {
        options.cancelFrame(handle);
        handle = null;
      }
    },
  };
}
