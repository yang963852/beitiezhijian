/**
 * 三维旋转手势（T55）：点击/拖动阈值、垂直滚动优先、取消复位与角度归一。
 */

import { describe, expect, it } from "vitest";
import {
  DRAG_THRESHOLD_PX,
  beginGesture,
  cancelGesture,
  createGesture,
  endGesture,
  moveGesture,
} from "../src/features/chronology/gesture";

function down(x = 100, y = 100, overrides: Record<string, unknown> = {}) {
  return beginGesture(createGesture(), {
    pointerId: 1,
    x,
    y,
    isPrimary: true,
    button: 0,
    ...overrides,
  });
}

describe("gesture", () => {
  it("treats movement within the threshold as a click at the start point", () => {
    let state = down();
    const moved = moveGesture(state, {
      x: 100 + DRAG_THRESHOLD_PX,
      y: 100,
      width: 200,
    });
    expect(moved.rotation).toBeNull();
    state = moved.state;
    const end = endGesture(state);
    expect(end.click).toEqual({ x: 100, y: 100 });
    expect(end.state.phase).toBe("idle");
  });

  it("rotates on horizontal drag and never emits a click", () => {
    let state = down();
    const moved = moveGesture(state, { x: 130, y: 102, width: 200 });
    expect(moved.dragging).toBe(true);
    expect(moved.capture).toBe(true);
    expect(moved.rotation).toBeCloseTo((30 / 200) * Math.PI * 2);
    state = moved.state;
    const end = endGesture(state);
    expect(end.click).toBeNull();
    expect(end.state.angle).toBeCloseTo((30 / 200) * Math.PI * 2);
  });

  it("lets vertical movement scroll the page instead of rotating", () => {
    let state = down();
    const moved = moveGesture(state, { x: 102, y: 160, width: 200 });
    expect(moved.dragging).toBe(false);
    expect(moved.rotation).toBeNull();
    state = moved.state;
    expect(state.phase).toBe("ignored");
    expect(endGesture(state).click).toBeNull();
  });

  it("resets after pointercancel and allows a later click", () => {
    let state = down();
    state = moveGesture(state, { x: 160, y: 100, width: 200 }).state;
    state = cancelGesture(state);
    expect(state.phase).toBe("idle");
    state = beginGesture(state, {
      pointerId: 2,
      x: 50,
      y: 50,
      isPrimary: true,
      button: 0,
    });
    const end = endGesture(state);
    expect(end.click).toEqual({ x: 50, y: 50 });
  });

  it("ignores non-primary pointers and non-left mouse buttons", () => {
    expect(
      beginGesture(createGesture(), {
        pointerId: 1,
        x: 10,
        y: 10,
        isPrimary: false,
        button: 0,
      }).phase
    ).toBe("idle");
    expect(
      beginGesture(createGesture(), {
        pointerId: 1,
        x: 10,
        y: 10,
        isPrimary: true,
        button: 2,
      }).phase
    ).toBe("idle");
  });

  it("does not start a second gesture while one is pending", () => {
    const state = down();
    const second = beginGesture(state, {
      pointerId: 2,
      x: 0,
      y: 0,
      isPrimary: true,
      button: 0,
    });
    expect(second).toBe(state);
  });

  it("maps one canvas width to a full turn and wraps the angle", () => {
    // 200px 对应一整圈；归一后回到 0。
    const moved = moveGesture(down(), { x: 300, y: 100, width: 200 });
    expect(Math.abs(moved.rotation!)).toBeLessThan(1e-9);
    // 150px（3/4 圈 = 1.5π）归一为 -0.5π。
    const threeQuarters = moveGesture(down(), { x: 250, y: 100, width: 200 });
    expect(threeQuarters.rotation).toBeCloseTo(-Math.PI / 2);
  });

  it("ignores movement with no active pointer", () => {
    const state = createGesture();
    expect(moveGesture(state, { x: 50, y: 50, width: 200 }).rotation).toBeNull();
    expect(endGesture(state).click).toBeNull();
  });
});
