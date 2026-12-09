/**
 * 三维生命周期（T56）：10 次进出无累积、监听器成对移除、RAF 归零、
 * contextlost 立即回退且 preventDefault。
 */

import { render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rendererState = vi.hoisted(() => ({
  instances: [] as Array<Record<string, unknown>>,
}));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeWebGLRenderer {
    domElement = document.createElement("canvas");
    params: unknown;
    calls = { render: 0, dispose: 0, forceContextLoss: 0 };

    constructor(params: unknown) {
      this.params = params;
      rendererState.instances.push(this as unknown as Record<string, unknown>);
    }

    setPixelRatio() {
      /* no-op */
    }

    setClearColor() {
      /* no-op */
    }

    setSize() {
      /* no-op */
    }

    render() {
      this.calls.render += 1;
    }

    dispose() {
      this.calls.dispose += 1;
    }

    forceContextLoss() {
      this.calls.forceContextLoss += 1;
    }
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

import { Timeline3D } from "../src/features/chronology/Timeline3D";

function fakeCanvas() {
  const context = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: [...text].length * 20 })),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
  };
  return {
    width: 0,
    height: 0,
    getContext: () => context,
  } as unknown as HTMLCanvasElement;
}

const work = {
  id: "w1",
  title_zh: "九成宫醴泉铭",
  title_en: null,
  study_category: "bei",
  dynasty_id: "tang",
  dynasty_qualifier: null,
  composition_date: {},
  chronology: { kind: "certain", start_year: 750, end_year: 750 },
  script: "楷书",
  object_count: 0,
  surviving_object_count: 0,
  collections: [],
};

function renderTimeline(extra: Partial<Parameters<typeof Timeline3D>[0]> = {}) {
  return render(
    <Timeline3D
      window={{ startYear: 700, endYear: 800 }}
      dynasties={[]}
      works={[work as never]}
      locale="zh"
      theme="light"
      label="三维编年"
      createCanvas={fakeCanvas}
      measureText={(text) => [...text].length * 20}
      {...extra}
    />
  );
}

let pendingRaf = new Set<number>();
let nextRaf = 1;

beforeEach(() => {
  rendererState.instances.length = 0;
  pendingRaf = new Set();
  nextRaf = 1;
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => {
      const id = nextRaf;
      nextRaf += 1;
      pendingRaf.add(id);
      return id;
    })
  );
  vi.stubGlobal(
    "cancelAnimationFrame",
    vi.fn((id: number) => {
      pendingRaf.delete(id);
    })
  );
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Timeline3D lifecycle", () => {
  it("disposes renderers, listeners and RAF across ten mount/unmount cycles", async () => {
    const windowAdd = vi.spyOn(window, "addEventListener");
    const windowRemove = vi.spyOn(window, "removeEventListener");
    const documentAdd = vi.spyOn(document, "addEventListener");
    const documentRemove = vi.spyOn(document, "removeEventListener");

    for (let cycle = 0; cycle < 10; cycle += 1) {
      const view = renderTimeline();
      await waitFor(() => expect(rendererState.instances.length).toBe(cycle + 1));
      expect(pendingRaf.size).toBeGreaterThan(0);
      view.unmount();
      expect(pendingRaf.size).toBe(0);
    }

    const renderers = rendererState.instances as unknown as Array<{
      calls: { dispose: number; forceContextLoss: number };
    }>;
    expect(renderers).toHaveLength(10);
    for (const renderer of renderers) {
      expect(renderer.calls.dispose).toBe(1);
      expect(renderer.calls.forceContextLoss).toBe(1);
    }
    expect(document.body.querySelectorAll("canvas")).toHaveLength(0);

    const countByType = (spy: ReturnType<typeof vi.spyOn>, type: string): number =>
      spy.mock.calls.filter((call) => call[0] === type).length;
    for (const type of ["resize", "pointerup", "pointercancel"]) {
      expect(countByType(windowAdd, type)).toBe(10);
      expect(countByType(windowRemove, type)).toBe(10);
    }
    expect(countByType(documentAdd, "visibilitychange")).toBe(10);
    expect(countByType(documentRemove, "visibilitychange")).toBe(10);
  });

  it("pauses the probe while hidden and restarts an unfinished probe when visible", async () => {
    const view = renderTimeline();
    await waitFor(() => expect(rendererState.instances.length).toBe(1));
    expect(pendingRaf.size).toBe(1);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pendingRaf.size).toBe(0);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pendingRaf.size).toBe(1);

    view.unmount();
    expect(pendingRaf.size).toBe(0);
  });

  it("falls back on webglcontextlost and prevents default exactly once", async () => {
    const onFailure = vi.fn();
    const view = renderTimeline({ onFailure });
    await waitFor(() => expect(rendererState.instances.length).toBe(1));
    const renderer = rendererState.instances[0] as unknown as {
      domElement: HTMLCanvasElement;
    };
    const event = new Event("webglcontextlost", { cancelable: true });
    renderer.domElement.dispatchEvent(event);

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure.mock.calls[0][0]).toBeInstanceOf(Error);
    expect((onFailure.mock.calls[0][0] as Error).message).toBe("context-lost");
    expect(event.defaultPrevented).toBe(true);

    view.unmount();
  });

  it("cleans up completely when StrictMode mounts effects twice", async () => {
    const view = render(
      <StrictMode>
        <Timeline3D
          window={{ startYear: 700, endYear: 800 }}
          dynasties={[]}
          works={[work as never]}
          locale="zh"
          theme="light"
          label="三维编年"
          createCanvas={fakeCanvas}
          measureText={(text) => [...text].length * 20}
        />
      </StrictMode>
    );
    await waitFor(() => expect(rendererState.instances.length).toBeGreaterThanOrEqual(1));
    view.unmount();
    const renderers = rendererState.instances as unknown as Array<{
      calls: { dispose: number; forceContextLoss: number };
    }>;
    for (const renderer of renderers) {
      expect(renderer.calls.dispose).toBe(1);
      expect(renderer.calls.forceContextLoss).toBe(1);
    }
    expect(pendingRaf.size).toBe(0);
    expect(document.body.querySelectorAll("canvas")).toHaveLength(0);
  });
});
