/**
 * 三维旋转指针状态机（T55）：纯逻辑，不读 DOM。
 *
 * - 仅主指针、鼠标左键；
 * - 总位移 ≤5px 视为点击，>5px 且水平主导才旋转；
 * - 垂直主导交给页面滚动（不旋转、不阻止默认行为）；
 * - pointercancel / lostpointercapture 复位，不锁死；
 * - 无惯性/缩放/倾斜（T19 非目标）。
 */

export function normalizeAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let value = angle % twoPi;
  if (value >= Math.PI) value -= twoPi;
  if (value < -Math.PI) value += twoPi;
  return value;
}

export type GesturePhase = "idle" | "pending" | "dragging" | "ignored";

export interface GestureState {
  phase: GesturePhase;
  pointerId: number | null;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  /** 累计旋转角度（弧度，归一到 [-π, π)）。 */
  angle: number;
  totalDx: number;
  totalDy: number;
}

export const DRAG_THRESHOLD_PX = 5;
const FULL_TURN = Math.PI * 2;

export function createGesture(angle = 0): GestureState {
  return {
    phase: "idle",
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    angle: normalizeAngle(angle),
    totalDx: 0,
    totalDy: 0,
  };
}

export interface PointerStartInput {
  pointerId: number;
  x: number;
  y: number;
  isPrimary: boolean;
  button: number;
}

/** 开始一次手势；非主指针/非左键不改变状态。 */
export function beginGesture(state: GestureState, input: PointerStartInput): GestureState {
  if (state.phase !== "idle") return state;
  if (!input.isPrimary || input.button !== 0) return state;
  return {
    ...state,
    phase: "pending",
    pointerId: input.pointerId,
    startX: input.x,
    startY: input.y,
    lastX: input.x,
    lastY: input.y,
    totalDx: 0,
    totalDy: 0,
  };
}

export interface PointerMoveInput {
  x: number;
  y: number;
  /** 画布 CSS 宽度；整宽对应一整圈。 */
  width: number;
}

export interface MoveResult {
  state: GestureState;
  /** 本帧后的绝对旋转角度；null 表示本次移动不旋转。 */
  rotation: number | null;
  dragging: boolean;
  /** 是否应在此刻调用 setPointerCapture。 */
  capture: boolean;
}

export function moveGesture(state: GestureState, input: PointerMoveInput): MoveResult {
  if (state.phase === "idle" || state.phase === "ignored") {
    return { state, rotation: null, dragging: false, capture: false };
  }

  const totalDx = input.x - state.startX;
  const totalDy = input.y - state.startY;

  if (state.phase === "pending") {
    const distance = Math.hypot(totalDx, totalDy);
    if (distance <= DRAG_THRESHOLD_PX) {
      return {
        state: { ...state, totalDx, totalDy },
        rotation: null,
        dragging: false,
        capture: false,
      };
    }
    if (Math.abs(totalDx) < Math.abs(totalDy)) {
      // 垂直主导：交给页面滚动，不旋转。
      return {
        state: { ...state, phase: "ignored", totalDx, totalDy },
        rotation: null,
        dragging: false,
        capture: false,
      };
    }
    const width = Math.max(input.width, 1);
    const angle = normalizeAngle(state.angle + (totalDx / width) * FULL_TURN);
    return {
      state: {
        ...state,
        phase: "dragging",
        lastX: input.x,
        lastY: input.y,
        totalDx,
        totalDy,
        angle,
      },
      rotation: angle,
      dragging: true,
      capture: true,
    };
  }

  // dragging
  const width = Math.max(input.width, 1);
  const deltaX = input.x - state.lastX;
  const angle = normalizeAngle(state.angle + (deltaX / width) * FULL_TURN);
  return {
    state: {
      ...state,
      lastX: input.x,
      lastY: input.y,
      totalDx,
      totalDy,
      angle,
    },
    rotation: angle,
    dragging: true,
    capture: false,
  };
}

export interface EndResult {
  state: GestureState;
  /** 点击坐标（pointerdown 起点）；拖动/取消/忽略为 null。 */
  click: { x: number; y: number } | null;
}

export function endGesture(state: GestureState): EndResult {
  if (state.phase === "pending") {
    const distance = Math.hypot(state.totalDx, state.totalDy);
    const click = distance <= DRAG_THRESHOLD_PX ? { x: state.startX, y: state.startY } : null;
    return {
      state: {
        ...createGesture(state.angle),
      },
      click,
    };
  }
  return { state: createGesture(state.angle), click: null };
}

/** pointercancel / lostpointercapture：复位状态但保留当前角度。 */
export function cancelGesture(state: GestureState): GestureState {
  return createGesture(state.angle);
}

export function isGestureActive(state: GestureState): boolean {
  return state.phase === "pending" || state.phase === "dragging";
}
