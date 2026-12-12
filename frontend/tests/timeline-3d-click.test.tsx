/**
 * T54 组件接线：点击可见标签调用 onSelectWork(workId)，空白处不触发。
 * 只 mock WebGLRenderer；标签图集/几何/raycast 使用真实 three 数学。
 */

import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

    camera?: PerspectiveCamera;
    render(_scene: unknown, camera: PerspectiveCamera) {
      this.camera = camera;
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

import { type PerspectiveCamera, Vector3 } from "three";
import { ATLAS_WORLD_HEIGHT } from "../src/features/chronology/label-atlas";
import { LABEL_RADIUS_EXTRA } from "../src/features/chronology/label-layout";
import { CYLINDER_RADIUS } from "../src/features/chronology/scene";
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

function projectClick(ndc: { x: number; y: number }) {
  return {
    clientX: ((ndc.x + 1) / 2) * 800,
    clientY: ((1 - ndc.y) / 2) * 600,
  };
}

beforeEach(() => {
  rendererState.instances.length = 0;
  document.body.innerHTML = "";
});

describe("Timeline3D label selection", () => {
  it("calls onSelectWork with the unique work id when the label is clicked", async () => {
    const onSelectWork = vi.fn();
    const onRotationChange = vi.fn();
    const onFailure = vi.fn();
    const { unmount } = render(
      <Timeline3D
        window={{ startYear: 700, endYear: 800 }}
        dynasties={[]}
        works={[work as never]}
        locale="zh"
        theme="light"
        label="三维编年"
        onSelectWork={onSelectWork}
        onRotationChange={onRotationChange}
        onFailure={onFailure}
        createCanvas={fakeCanvas}
        measureText={(text) => [...text].length * 20}
      />
    );

    await waitFor(() => expect(rendererState.instances.length).toBe(1));
    const renderer = rendererState.instances[0] as unknown as {
      domElement: HTMLCanvasElement;
      camera: PerspectiveCamera;
    };
    const canvas = renderer.domElement;
    const rect = vi.fn(() => ({
      left: 0,
      top: 0,
      width: 800,
      height: 600,
      right: 800,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }));
    Object.defineProperty(canvas, "getBoundingClientRect", {
      configurable: true,
      value: rect,
    });
    expect(onFailure).not.toHaveBeenCalled();

    // 年份恰在窗口中心，按实际渲染相机投影标签中心。
    const labelWorld = new Vector3(
      0,
      ATLAS_WORLD_HEIGHT / 2,
      CYLINDER_RADIUS + LABEL_RADIUS_EXTRA
    ).project(renderer.camera);
    const point = projectClick(labelWorld);
    const firePointer = (type: string, clientX: number, clientY: number) => {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX,
          clientY,
          bubbles: true,
        })
      );
    };

    // 点击（位移 ≤5px）→ 选中唯一 workId。
    firePointer("pointerdown", point.clientX, point.clientY);
    firePointer("pointerup", point.clientX, point.clientY);
    expect(onSelectWork).toHaveBeenCalledWith("w1");

    // pointercancel 不锁死；随后仍可点击。
    onSelectWork.mockClear();
    firePointer("pointerdown", point.clientX, point.clientY);
    firePointer("pointercancel", point.clientX, point.clientY);
    firePointer("pointerdown", point.clientX, point.clientY);
    firePointer("pointerup", point.clientX, point.clientY);
    expect(onSelectWork).toHaveBeenCalledWith("w1");

    // 水平拖动只旋转，不触发详情跳转。
    onSelectWork.mockClear();
    firePointer("pointerdown", 400, 300);
    firePointer("pointermove", 500, 300);
    firePointer("pointerup", 500, 300);
    expect(onSelectWork).not.toHaveBeenCalled();
    expect(onRotationChange).toHaveBeenCalled();
    expect(Math.abs(onRotationChange.mock.calls.at(-1)![0])).toBeGreaterThan(0);

    // 空白处点击不触发。
    onSelectWork.mockClear();
    firePointer("pointerdown", 5, 5);
    firePointer("pointerup", 5, 5);
    expect(onSelectWork).not.toHaveBeenCalled();

    unmount();
  });

  it("opens the work only when the already selected label is clicked again", async () => {
    const onSelectWork = vi.fn();
    const onOpenWork = vi.fn();
    const onFailure = vi.fn();
    const { unmount } = render(
      <Timeline3D
        window={{ startYear: 700, endYear: 800 }}
        dynasties={[]}
        works={[work as never]}
        locale="zh"
        theme="light"
        label="三维编年"
        selectedWorkId="w1"
        onSelectWork={onSelectWork}
        onOpenWork={onOpenWork}
        onFailure={onFailure}
        createCanvas={fakeCanvas}
        measureText={(text) => [...text].length * 20}
      />
    );

    await waitFor(() => expect(rendererState.instances.length).toBe(1));
    const renderer = rendererState.instances[0] as unknown as {
      domElement: HTMLCanvasElement;
      camera: PerspectiveCamera;
    };
    const canvas = renderer.domElement;
    Object.defineProperty(canvas, "getBoundingClientRect", {
      configurable: true,
      value: vi.fn(() => ({
        left: 0,
        top: 0,
        width: 800,
        height: 600,
        right: 800,
        bottom: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      })),
    });

    // 唯一标签的本地角度为 0，转到正面后仍在原处。
    const labelWorld = new Vector3(
      0,
      ATLAS_WORLD_HEIGHT / 2,
      CYLINDER_RADIUS + LABEL_RADIUS_EXTRA
    ).project(renderer.camera);
    const point = projectClick(labelWorld);
    const firePointer = (type: string, clientX: number, clientY: number) => {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX,
          clientY,
          bubbles: true,
        })
      );
    };

    firePointer("pointerdown", point.clientX, point.clientY);
    firePointer("pointerup", point.clientX, point.clientY);

    expect(onOpenWork).toHaveBeenCalledWith("w1");
    expect(onSelectWork).not.toHaveBeenCalled();

    unmount();
  });
});
