/**
 * WebGL 2 预检（T56）：支持/不支持/异常，并释放临时上下文。
 */

import { describe, expect, it, vi } from "vitest";
import { supportsWebgl2 } from "../src/features/chronology/webgl-support";

function fakeCanvas(context: unknown) {
  return {
    getContext: vi.fn((kind: string) => (kind === "webgl2" ? context : null)),
  } as unknown as HTMLCanvasElement;
}

describe("supportsWebgl2", () => {
  it("returns true and releases the temporary context", () => {
    const loseContext = vi.fn();
    const canvas = fakeCanvas({
      getExtension: vi.fn(() => ({ loseContext })),
    });
    expect(supportsWebgl2({ createCanvas: () => canvas })).toBe(true);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it("returns false when the context cannot be created", () => {
    expect(supportsWebgl2({ createCanvas: () => fakeCanvas(null) })).toBe(false);
  });

  it("returns false when context creation throws", () => {
    const canvas = {
      getContext: () => {
        throw new Error("boom");
      },
    } as unknown as HTMLCanvasElement;
    expect(supportsWebgl2({ createCanvas: () => canvas })).toBe(false);
  });
});
