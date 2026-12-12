/**
 * 基础圆柱场景（T53）：只 mock 碰 GPU/DOM 的 WebGLRenderer，
 * 保留 three 的真实几何/相机/材质数学。jsdom 没有 WebGL2。
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const rendererState = vi.hoisted(() => ({
  instances: [] as Array<Record<string, unknown>>,
}));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeWebGLRenderer {
    domElement = document.createElement("canvas");
    params: unknown;
    calls = {
      render: 0,
      dispose: 0,
      forceContextLoss: 0,
      sizes: [] as Array<[number, number]>,
      ratios: [] as number[],
    };

    constructor(params: unknown) {
      this.params = params;
      rendererState.instances.push(this as unknown as Record<string, unknown>);
    }

    setPixelRatio(value: number) {
      this.calls.ratios.push(value);
    }

    setClearColor() {
      /* no-op */
    }

    setSize(width: number, height: number) {
      this.calls.sizes.push([width, height]);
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

import { TimelineScene } from "../src/features/chronology/scene";
import { FALLBACK_TIMELINE_THEME } from "../src/features/chronology/theme";

function fakeCanvas() {
  const context = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: (kind: string) => (kind === "2d" ? context : null),
  };
  return canvas as unknown as HTMLCanvasElement;
}

const dynasties = [
  {
    id: "tang",
    zh: "唐",
    en: "Tang",
    start_year: 618,
    end_year: 907,
    sort_order: 0,
  },
];

function makeContainer(width = 800, height = 600) {
  const container = document.createElement("div");
  Object.defineProperty(container, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(container, "clientHeight", { configurable: true, value: height });
  document.body.appendChild(container);
  return container;
}

function makeScene(container = makeContainer()) {
  // 模拟高 DPR 显示器：构造器与 resize 读取同一值，避免测试注入与全局分叉。
  Object.defineProperty(window, "devicePixelRatio", {
    configurable: true,
    value: 3,
  });
  return new TimelineScene({
    container,
    window: { startYear: 700, endYear: 800 },
    dynasties,
    theme: FALLBACK_TIMELINE_THEME,
    locale: "zh",
    createCanvas: fakeCanvas,
    devicePixelRatio: 3,
  });
}

beforeEach(() => {
  rendererState.instances.length = 0;
  document.body.innerHTML = "";
  Object.defineProperty(window, "devicePixelRatio", {
    configurable: true,
    value: 1,
  });
});

describe("TimelineScene", () => {
  it("creates a low-power, DPR-capped renderer and an open cylinder", () => {
    const container = makeContainer();
    const scene = makeScene(container);
    const renderer = rendererState.instances[0] as unknown as {
      params: Record<string, unknown>;
      calls: { ratios: number[]; sizes: Array<[number, number]> };
      domElement: HTMLCanvasElement;
    };

    expect(renderer.params).toMatchObject({
      antialias: false,
      alpha: true,
      powerPreference: "low-power",
    });
    expect(renderer.calls.ratios).toEqual([2]);
    expect(renderer.calls.sizes).toContainEqual([800, 600]);
    expect(container.contains(renderer.domElement)).toBe(true);
    expect(renderer.domElement.getAttribute("aria-hidden")).toBe("true");

    expect(scene.geometry.parameters.radiusTop).toBe(1.6);
    expect(scene.geometry.parameters.radiusBottom).toBe(1.6);
    expect(scene.geometry.parameters.height).toBe(6);
    expect(scene.geometry.parameters.radialSegments).toBe(64);
    expect(scene.geometry.parameters.openEnded).toBe(true);
    expect(scene.camera.aspect).toBeCloseTo(800 / 600);
    const frontDistance = scene.camera.position.z - scene.geometry.parameters.radiusTop;
    const visibleHeight = 2 * frontDistance * Math.tan((scene.camera.fov * Math.PI) / 360);
    expect(visibleHeight).toBeGreaterThan(scene.geometry.parameters.height);
    expect(scene.material.map).not.toBeNull();

    scene.dispose();
  });

  it("renders on demand and rebuilds the texture without rebuilding the scene", () => {
    const scene = makeScene();
    const renderer = rendererState.instances[0] as unknown as {
      calls: { render: number };
    };
    const oldTexture = scene.material.map;
    const disposeOld = vi.spyOn(oldTexture!, "dispose");
    const renderBefore = renderer.calls.render;

    scene.setRotation(Math.PI / 4);
    expect(scene.getRotation()).toBeCloseTo(Math.PI / 4);
    expect(renderer.calls.render).toBe(renderBefore + 1);

    scene.update({ window: { startYear: 750, endYear: 850 } });
    expect(disposeOld).toHaveBeenCalledTimes(1);
    expect(scene.material.map).not.toBe(oldTexture);
    expect(renderer.calls.render).toBe(renderBefore + 2);
    // 相机/几何保持同一实例。
    expect(scene.scene.children[0]).toBe(scene.cylinderGroup);

    scene.dispose();
  });

  it("resizes the camera and renderer only for positive dimensions", () => {
    const scene = makeScene();
    const renderer = rendererState.instances[0] as unknown as {
      calls: { sizes: Array<[number, number]> };
    };
    scene.resize(1024, 512);
    expect(renderer.calls.sizes.at(-1)).toEqual([1024, 512]);
    expect(scene.camera.aspect).toBeCloseTo(2);

    // 窄屏后退相机，避免圆柱被横向裁切。
    scene.resize(300, 600);
    expect(scene.camera.position.z).toBeGreaterThan(8.5);

    const sizesBefore = renderer.calls.sizes.length;
    scene.resize(0, 512);
    expect(renderer.calls.sizes.length).toBe(sizesBefore);

    // 显示器缩放变化时更新 DPR，仍不超过 2。
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 1.5,
    });
    scene.resize(800, 600);
    expect(renderer.calls.ratios.at(-1)).toBe(1.5);
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 1,
    });

    scene.dispose();
  });

  it("cleans up the canvas and renderer when texture creation fails", () => {
    const container = makeContainer();
    const no2d = {
      width: 0,
      height: 0,
      getContext: () => null,
    } as unknown as HTMLCanvasElement;
    expect(
      () =>
        new TimelineScene({
          container,
          window: { startYear: 700, endYear: 800 },
          dynasties,
          theme: FALLBACK_TIMELINE_THEME,
          locale: "zh",
          createCanvas: () => no2d,
        })
    ).toThrow("2D canvas context is unavailable");
    expect(container.querySelector("canvas")).toBeNull();
    const renderer = rendererState.instances[0] as unknown as {
      calls: { dispose: number; forceContextLoss: number };
    };
    expect(renderer.calls.dispose).toBe(1);
    expect(renderer.calls.forceContextLoss).toBe(1);
  });

  it("disposes geometry, material, texture and renderer and removes the canvas", () => {
    const scene = makeScene();
    const renderer = rendererState.instances[0] as unknown as {
      calls: { dispose: number; forceContextLoss: number };
      domElement: HTMLCanvasElement;
    };
    const geometryDispose = vi.spyOn(scene.geometry, "dispose");
    const materialDispose = vi.spyOn(scene.material, "dispose");
    const textureDispose = vi.spyOn(scene.material.map!, "dispose");

    scene.dispose();

    expect(geometryDispose).toHaveBeenCalled();
    expect(materialDispose).toHaveBeenCalled();
    expect(textureDispose).toHaveBeenCalled();
    expect(renderer.calls.dispose).toBe(1);
    expect(renderer.calls.forceContextLoss).toBe(1);
    expect(document.body.contains(renderer.domElement)).toBe(false);

    // 重复销毁不重复释放渲染器。
    scene.dispose();
    expect(renderer.calls.dispose).toBe(1);
  });
});
