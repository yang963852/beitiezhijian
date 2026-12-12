/**
 * 三维编年基础场景（T53）：单一竖直开口圆柱 + 朝代色带/年份刻度纹理。
 *
 * 边界（T19 §2.2/§7）：
 * - 不请求数据、不读 URL、不依赖 React；
 * - 按需渲染（只在挂载、resize、update、旋转后画一帧），无持续 RAF；
 * - dispose 释放几何/材质/纹理/渲染器并移除 canvas；
 * - labels/picking 由 T54 的 labels 模块挂到 cylinderGroup。
 */

import {
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import type { Dynasty } from "../../api/client";
import type { Locale } from "../../i18n/use-locale";
import { buildCylinderTexture } from "./cylinder-texture";
import type { TimelineWindow } from "./timeline-data";
import type { TimelineTheme } from "./theme";

export const CYLINDER_RADIUS = 1.6;
export const CYLINDER_HEIGHT = 6;
export const CYLINDER_RADIAL_SEGMENTS = 64;
export const CAMERA_DISTANCE = 8.5;
export const MAX_PIXEL_RATIO = 2;
export const MAX_ANISOTROPY = 8;

export interface TimelineSceneOptions {
  container: HTMLElement;
  window: TimelineWindow;
  dynasties: readonly Dynasty[];
  theme: TimelineTheme;
  locale: Locale;
  /** 测试注入 2D canvas；浏览器默认 document.createElement。 */
  createCanvas?: () => HTMLCanvasElement;
  /** 测试注入 DPR；默认 window.devicePixelRatio。 */
  devicePixelRatio?: number;
}

export interface TimelineSceneUpdate {
  window?: TimelineWindow;
  dynasties?: readonly Dynasty[];
  theme?: TimelineTheme;
  locale?: Locale;
}

interface SceneState {
  window: TimelineWindow;
  dynasties: readonly Dynasty[];
  theme: TimelineTheme;
  locale: Locale;
}

export class TimelineScene {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** 旋转/标签都挂在这里（T55）。 */
  readonly cylinderGroup: Group;
  /** 圆柱本身，供 T54 拾取时判断遮挡。 */
  readonly cylinderMesh: Mesh;
  readonly geometry: CylinderGeometry;
  readonly material: MeshBasicMaterial;

  private readonly container: HTMLElement;
  private readonly createCanvas?: () => HTMLCanvasElement;
  private state: SceneState;
  private texture: CanvasTexture | null = null;
  private disposed = false;
  private rotationY = 0;
  private pixelRatio = 1;

  constructor(options: TimelineSceneOptions) {
    this.container = options.container;
    this.createCanvas = options.createCanvas;
    this.state = {
      window: options.window,
      dynasties: options.dynasties,
      theme: options.theme,
      locale: options.locale,
    };

    this.renderer = new WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: "low-power",
    });
    const ratio =
      options.devicePixelRatio ?? (typeof window !== "undefined" ? window.devicePixelRatio : 1);
    this.pixelRatio = Math.min(ratio || 1, MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    // 水平拖动由自定义手势处理；垂直手势保留页面滚动（T19 §5.1）。
    this.renderer.domElement.style.touchAction = "pan-y";
    this.renderer.domElement.style.userSelect = "none";
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.container.appendChild(this.renderer.domElement);

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(45, 1, 0.1, 100);
    this.camera.position.set(0, 0, CAMERA_DISTANCE);
    this.camera.lookAt(0, 0, 0);

    this.geometry = new CylinderGeometry(
      CYLINDER_RADIUS,
      CYLINDER_RADIUS,
      CYLINDER_HEIGHT,
      CYLINDER_RADIAL_SEGMENTS,
      1,
      true
    );
    this.material = new MeshBasicMaterial({ color: 0xffffff });
    this.cylinderMesh = new Mesh(this.geometry, this.material);
    this.cylinderGroup = new Group();
    this.cylinderGroup.add(this.cylinderMesh);
    this.scene.add(this.cylinderGroup);

    try {
      this.rebuildTexture();
      this.resize(
        Math.max(this.container.clientWidth, 1) || 640,
        Math.max(this.container.clientHeight, 1) || 480
      );
      this.render();
    } catch (error) {
      // 构造失败时不能把已挂载的 canvas/渲染器留给页面（如 2D 上下文缺失）。
      this.dispose();
      throw error;
    }
  }

  /** 窗口/朝代/主题/语言变化时重建纹理；不重建场景。 */
  update(update: TimelineSceneUpdate): void {
    if (this.disposed) return;
    const next: SceneState = {
      window: update.window ?? this.state.window,
      dynasties: update.dynasties ?? this.state.dynasties,
      theme: update.theme ?? this.state.theme,
      locale: update.locale ?? this.state.locale,
    };
    const changed =
      next.window.startYear !== this.state.window.startYear ||
      next.window.endYear !== this.state.window.endYear ||
      next.dynasties !== this.state.dynasties ||
      next.theme !== this.state.theme ||
      next.locale !== this.state.locale;
    this.state = next;
    if (changed) {
      this.rebuildTexture();
      this.render();
    }
  }

  /** 水平旋转（弧度）；T55 的输入层调用。 */
  setRotation(angle: number): void {
    if (this.disposed) return;
    this.rotationY = angle;
    this.cylinderGroup.rotation.y = angle;
    this.render();
  }

  getRotation(): number {
    return this.rotationY;
  }

  resize(width: number, height: number): void {
    if (this.disposed || width <= 0 || height <= 0) return;
    // 显示器/缩放变化时更新 DPR，仍不超过 2（T19 §8.1）。
    const ratio =
      typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1;
    const nextPixelRatio = Math.min(ratio || 1, MAX_PIXEL_RATIO);
    if (nextPixelRatio !== this.pixelRatio) {
      this.pixelRatio = nextPixelRatio;
      this.renderer.setPixelRatio(nextPixelRatio);
    }
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // 窄屏时后退相机，保证圆柱（含未来标签余量）不被横向裁切。
    const halfFov = (this.camera.fov * Math.PI) / 360;
    const neededDistance = (CYLINDER_RADIUS + 0.5) / (Math.tan(halfFov) * this.camera.aspect);
    // 上下边缘最近处位于圆柱前壁，按中心距取景会切掉两端的刻度和标题。
    const fitHeight = CYLINDER_RADIUS + (CYLINDER_HEIGHT / 2 + 0.25) / Math.tan(halfFov);
    this.camera.position.z = Math.max(CAMERA_DISTANCE, neededDistance, fitHeight);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.render();
  }

  render(): void {
    if (this.disposed) return;
    // 真实 WebGLRenderer 会在 render 内更新世界矩阵；这里显式更新，
    // 使 raycast 在按需渲染与测试 fake renderer 下也使用一致的世界坐标。
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    // 单所有权：场景只释放圆柱自身的几何/材质/纹理；标签层由
    // TimelineLabels.dispose() 释放，避免遍历子节点造成重复释放。
    this.geometry.dispose();
    this.material.dispose();
    this.texture?.dispose();
    this.texture = null;

    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
    this.scene.clear();
  }

  private rebuildTexture(): void {
    const result = buildCylinderTexture({
      window: this.state.window,
      dynasties: this.state.dynasties,
      theme: this.state.theme,
      locale: this.state.locale,
      createCanvas: this.createCanvas,
    });
    const texture = new CanvasTexture(result.canvas);
    texture.colorSpace = SRGBColorSpace;
    // 圆柱侧面的刻度与朝代名处在斜视角，各向异性过滤让文字边缘更干净。
    // 测试用的假渲染器没有 capabilities，按 1 退化。
    const maxAnisotropy = this.renderer.capabilities?.getMaxAnisotropy?.() ?? 1;
    texture.anisotropy = Math.min(MAX_ANISOTROPY, maxAnisotropy);
    texture.needsUpdate = true;

    const previous = this.texture;
    this.texture = texture;
    this.material.map = texture;
    this.material.needsUpdate = true;
    previous?.dispose();
  }
}
