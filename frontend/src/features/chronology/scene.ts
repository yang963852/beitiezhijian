/**
 * 编年朝代树的 Three.js 场景（仅通过 WebGL 2 预检后惰性加载）。
 *
 * 视觉约定：正交投影让朝代高度不随旋转改变；所有枝干、叶与花苞在重建时
 * 烘焙成单个带顶点色的网格，每帧只需一次绘制调用。DOM 按钮不进入 WebGL，
 * 而是跟随枝梢投影更新位置及 --reach / --leader 变量，兼作键盘与读屏入口。
 *
 * 生命周期：mountTree 创建渲染器并监听容器尺寸，宽度变化时重建几何；
 * dispose 释放几何、材质、渲染器并强制丢失上下文，避免占用浏览器配额。
 */

import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  Group,
  Matrix3,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { normalizeAngle } from "./gesture";
import type { Branch } from "./timeline-data";
import type { TimelineTheme } from "./theme";

// 每个朝代占一行、约 44px 高；最小 330px 保证少数朝代时画面不显得局促。
export const rowHeight = 44;
export const treeHeight = (n: number) => Math.max(330, n * rowHeight + 88);

/** 管面沿曲线逐渐收细，纵向浅沟形成树皮棱线。 */
function wood(points: Vector3[], base: number, tip: number, steps: number) {
  const curve = new CatmullRomCurve3(points);
  const sides = base > 10 ? 32 : 10;
  const tube = new TubeGeometry(curve, steps, 1, sides, false);
  const { position, normal } = tube.attributes;
  const center = new Vector3(),
    out = new Vector3();
  // 沿树皮留出断续枯笔。只给粗枝写浓淡，不在每帧重算，也不影响枝梢投影。
  const wash = base >= 2 ? new Float32Array(position.count) : null;
  // TubeGeometry 的顶点按 (steps+1)*(sides+1) 网格排列，直接改 position
  // 把标准圆管捏成带沟纹的树干；计算顶点顺序时须与之一致。
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, center);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      const grain =
        1 +
        0.084 * Math.sin((2 * Math.PI * j * 7) / sides + 5 * t) +
        0.046 * Math.cos((2 * Math.PI * j * 3) / sides - 9 * t);
      out
        .fromBufferAttribute(normal, k)
        .multiplyScalar((base * (1 - t) + tip * t) * grain)
        .add(center);
      position.setXYZ(k, out.x, out.y, out.z);
      if (wash) {
        const angle = (j / sides) * 2 * Math.PI;
        const streak = Math.cos(7 * angle + 5 * t) * Math.sin(3 * angle - 11 * t);
        wash[k] = Math.max(0, streak - 0.38) * (0.24 + 0.13 * Math.sin(83 * t));
      }
    }
  }
  if (wash) tube.setAttribute("wash", new BufferAttribute(wash, 1));
  tube.computeVertexNormals();
  return tube;
}

/** 主干中轴线：在 X/Z 方向轻微摆动，旋转时呈现纵深而不是一根直柱。 */
function spine(y: number) {
  return new Vector3(
    15 * Math.sin(y / 73) - 7 * Math.sin(y / 29) + 3 * Math.cos(y / 13),
    y,
    9 * Math.sin(y / 56)
  );
}

/** 把所有枝干烘焙成一个网格：材质相同，合批后每帧只需一次绘制调用。 */
function mergeLimbs(
  meshes: Mesh<BufferGeometry, MeshStandardMaterial>[],
  highlight: Color
): BufferGeometry {
  let vertexCount = 0;
  let indexCount = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    vertexCount += geometry.getAttribute("position").count;
    const index = geometry.getIndex();
    indexCount += index ? index.count : geometry.getAttribute("position").count;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(indexCount);
  const point = new Vector3();
  const normal = new Vector3();
  const normalMatrix = new Matrix3();
  const tint = new Color();
  let vertexOffset = 0;
  let indexOffset = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute("position");
    const normalAttr = geometry.getAttribute("normal");
    const wash = geometry.getAttribute("wash");
    const index = geometry.getIndex();
    const matrix = mesh.matrixWorld;
    normalMatrix.getNormalMatrix(matrix);
    // 合并前把顶点变换到统一世界空间，并把各网格的材质色写入顶点色。
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix);
      normal.fromBufferAttribute(normalAttr, i).applyMatrix3(normalMatrix).normalize();
      const offset = (vertexOffset + i) * 3;
      positions[offset] = point.x;
      positions[offset + 1] = point.y;
      positions[offset + 2] = point.z;
      normals[offset] = normal.x;
      normals[offset + 1] = normal.y;
      normals[offset + 2] = normal.z;
      tint.copy(mesh.material.color);
      if (wash) tint.lerp(highlight, wash.getX(i));
      tint.toArray(colors, offset);
    }
    if (index) {
      for (let i = 0; i < index.count; i++) {
        indices[indexOffset + i] = vertexOffset + index.getX(i);
      }
      indexOffset += index.count;
    } else {
      for (let i = 0; i < position.count; i++) {
        indices[indexOffset + i] = vertexOffset + i;
      }
      indexOffset += position.count;
    }
    vertexOffset += position.count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * 构建整棵朝代树几何：主干、根系、每个朝代一根侧枝及示意性叶/花苞。
 * 返回的 tips 保留各枝梢的局部坐标与转角，供 DOM 按钮投影定位。
 */
export function createTree(branches: Branch[], width: number, theme: TimelineTheme) {
  const tree = new Group();
  const height = treeHeight(branches.length);
  // 白天枯笔露出纸色，夜晚用亮色勾出树皮与花瓣，主干避开题签的亮白。
  const highlight = new Color(theme.night ? theme.ink : theme.surface);
  const ink = new MeshStandardMaterial({
    color: theme.night
      ? new Color(theme.line).lerp(new Color(theme.ink3), 0.28)
      : new Color(theme.ink).lerp(new Color(theme.ink3), 0.16),
  });
  const leaf = new MeshStandardMaterial({ color: theme.ink3 });
  const cinnabar = new MeshStandardMaterial({ color: theme.accent });
  const pale = new MeshStandardMaterial({
    color: new Color(theme.accent).lerp(highlight, 0.36),
  });
  function limb(parent: Group, points: Vector3[], base: number, tip: number, steps = 18) {
    parent.add(new Mesh(wood(points, base, tip, steps), ink));
  }
  // 叶和花苞像两种笔点。复用球面，随枝干一起转动，颜色在合批时写入顶点。
  const dab = new SphereGeometry(1, 7, 4);
  function mark(
    parent: Group,
    at: Vector3,
    tint: MeshStandardMaterial,
    w: number,
    h: number,
    tilt: number
  ) {
    const mesh = new Mesh(dab, tint);
    mesh.position.copy(at);
    mesh.scale.set(w, h, w * 0.8);
    mesh.rotation.z = tilt;
    parent.add(mesh);
  }
  // 五瓣围合，花心深、花瓣浅。与叶片复用同一几何，转动时能看到花的侧面。
  function blossom(parent: Group, at: Vector3, size: number, phase: number) {
    for (let i = 0; i < 5; i++) {
      const a = phase + (i * 2 * Math.PI) / 5;
      const offset = new Vector3(4.2 * Math.cos(a), 4.2 * Math.sin(a), Math.sin(a * 2));
      mark(parent, at.clone().addScaledVector(offset, size), pale, 3.5 * size, 4 * size, a);
    }
    mark(parent, at, cinnabar, 3 * size, 2.8 * size, phase);
  }

  // 主干半径随画布宽度缩放并封顶，窄屏不压住两侧题签。
  const r = Math.min(16, width * 0.029);
  limb(
    tree,
    Array.from({ length: 38 }, (_, i) => spine(16 + (i * (height - 29)) / 37)),
    r,
    0.55,
    138
  );
  // 九条根系绕主干均匀旋转，给树干底部一个稳定的视觉基座。
  for (let i = 0; i < 9; i++) {
    const root = new Group();
    root.position.copy(spine(60));
    root.rotation.y = i * 2.4;
    tree.add(root);
    limb(
      root,
      [
        new Vector3(),
        new Vector3(r, -32, 0),
        new Vector3(r * 2, -46, 3),
        new Vector3(r * (3 + (i % 3)), -52, 6),
      ],
      r * 0.59,
      0.5
    );
  }
  // 每个朝代一根侧枝：y 沿主干均匀分布，朝向左右交替并带轻微扰动，
  // 使相邻朝代的枝梢不会重叠在同一屏幕位置。
  const tips = branches.map(({ works }, i) => {
    const y =
      branches.length === 1 ? height * 0.51 : 82 + (i * (height - 132)) / (branches.length - 1);
    const base = spine(y - 32);
    const group = new Group();
    group.position.copy(base);
    const angle = (i % 2 ? 0 : Math.PI) + 0.72 * Math.sin(i * 5.1);
    group.rotation.y = angle;
    tree.add(group);
    // 侧枝长度受可视宽度约束，宽度不足 560px 时进一步收短，避免伸出画布。
    const length =
      Math.max(22, Math.min(325, width * 0.5 - (width < 560 ? 113 : 196))) *
      (0.84 + 0.14 * Math.sin(i * 2.1));
    const point = (t: number) =>
      new Vector3(
        length * t,
        32 * (1 - (1 - t) ** (2.2 + 1.1 * Math.sin(i))) +
          (Math.sin(9 * t + i) + 0.42 * Math.cos(18 * t - i)) *
            Math.min(10, length / 15) *
            Math.sin(t * Math.PI),
        Math.sin(t * 5) * length * 0.045
      );
    limb(
      group,
      Array.from({ length: 10 }, (_, j) => point(j / 9)),
      Math.min(5.2, r * 0.32, r * (1.13 - y / height)),
      0.48
    );
    // 总览细枝只示意疏密，近景逐件展现，避免总览几何数量随馆藏无限增长。
    const n = Math.min(works.length, Math.max(1, Math.floor(length / 23)));
    for (let j = 0; j < n; j++) {
      const p = point(0.21 + (0.62 * (j + 0.4)) / n);
      const side = (j + i) % 3 === 0 ? -1 : 1;
      const dy = side * (16 + 11 * Math.sin(j * 4 + i));
      const dx = Math.min(28 + 11 * Math.cos(j + i), length * 0.15);
      const end = p.clone().add(new Vector3(dx, dy, 7 * Math.cos(j)));
      const mid = p.clone().add(new Vector3(dx * 0.65, dy * 0.26, 1));
      limb(group, [p, mid, end], 1.05, 0.22, 5);
      const size = width < 560 ? 0.74 : 1;
      if ((i + j) % 3 === 0) {
        blossom(group, end, size * (0.9 + 0.14 * Math.sin(i + j)), i + j);
        mark(group, mid, cinnabar, 2.4 * size, 3.1 * size, side);
      } else if ((i + j) % 3 === 2) {
        mark(group, end, cinnabar, 3.1 * size, 3.6 * size, -side * 0.5);
        mark(group, end.clone().add(new Vector3(3, side * 2, -1)), pale, 2.5 * size, 2.9 * size, 0);
      } else {
        mark(group, end, leaf, 2.3 * size, 7 * size, -side * 0.85);
      }
      mark(
        group,
        mid.add(new Vector3(3 * size, -side * size, 0)),
        leaf,
        2 * size,
        6 * size,
        side * 1.3
      );
    }
    return { angle, group, tip: point(1), target: point(0.55) };
  });
  // 保留空枝组供按钮定位，几何体统一合并后只保留一个 Mesh。
  tree.updateMatrixWorld(true);
  const limbs: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  tree.traverse((obj) => {
    if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial) limbs.push(obj);
  });
  const geometry = mergeLimbs(limbs, highlight);
  for (const mesh of limbs) {
    mesh.removeFromParent();
    // 共享的叶/苞球面 dab 只释放一次，各枝干独立几何在这里释放。
    if (mesh.geometry !== dab) mesh.geometry.dispose();
  }
  dab.dispose();
  for (const tint of [ink, leaf, cinnabar, pale]) tint.dispose();
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  tree.add(new Mesh(geometry, material));
  return {
    tree,
    tips,
    height,
    dispose() {
      tree.traverse((obj) => {
        if (obj instanceof Mesh) obj.geometry.dispose();
      });
      material.dispose();
    },
  };
}

/** 正交投影保持朝代高度不随旋转改变。按钮随枝梢投影移动，亦是键盘入口。 */
export function mountTree(
  host: HTMLElement,
  branches: Branch[],
  theme: TimelineTheme,
  initialAngle: number
) {
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
  // 透明背景配合页面纸色；pixelRatio 封顶 2 以控制高分屏填充率。
  const renderer = new WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  // 画布对读屏隐藏，真正的交互入口是 host 内的按钮列表。
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  // 月光从题头右上方落下，减弱环境光，保留枝干的背光面。
  const light = theme.night
    ? new DirectionalLight(0xd5e8ff, 2.8)
    : new DirectionalLight(0xfff3db, 1.2);
  light.position.set(theme.night ? 7 : -4, 6, 5);
  scene.add(light, new AmbientLight(0xffffff, theme.night ? 1.45 : 2.55));
  const buttons = Array.from(host.querySelectorAll("button"));
  let model: ReturnType<typeof createTree> | undefined;
  let angle = initialAngle,
    frame = 0;
  const center = new Vector3();
  const target = new Vector3();
  const world = new Vector3();
  // rotation 是树的当前角度；progress 为趋近动画进度（0 静态，1 完成），
  // index 指定要正对相机的朝代。过渡期间按钮隐藏，因此不更新按钮投影。
  function draw(rotation: number, progress = 0, index = -1) {
    if (!model) return;
    const { tree, tips, height } = model;
    const selected = tips[index];
    tree.rotation.y =
      rotation + (selected ? normalizeAngle(-selected.angle - rotation) * progress : 0);
    tree.updateMatrixWorld(true);
    center.set(0, height / 2, 0);
    if (selected) {
      center.lerp(selected.group.localToWorld(target.copy(selected.target)), progress);
    }
    camera.position.set(center.x, center.y, 1200);
    camera.zoom = 1 + progress * 5;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    if (progress > 0) return;
    tips.forEach(({ group, tip }, i) => {
      const pos = group.localToWorld(world.copy(tip));
      const side = pos.x < 0 ? -1 : 1;
      // 最小 24px 偏移保证题签不压住树干中轴；CSS 用 --reach 限制标签最大宽度。
      const x = side * Math.max(24, Math.abs(pos.x));
      const button = buttons[i];
      button.style.setProperty("--reach", Math.max(0, Math.abs(x) - 12) + "px");
      // 枝梢转到树干前后时，题签让开中轴，用引线接回实际投影。
      button.style.setProperty("--leader", Math.abs(x - pos.x) + "px");
      button.style.left = `calc(50% + ${x}px)`;
      button.style.top = `${height - pos.y}px`;
      button.dataset.side = side < 0 ? "left" : "right";
    });
  }
  let lastWidth = 0;
  function resize() {
    const width = host.clientWidth;
    // 只响应宽度变化：高度由 treeHeight 决定，字体变化或观察器抖动无需重建。
    if (!width || width === lastWidth) return;
    lastWidth = width;
    if (model) {
      scene.remove(model.tree);
      model.dispose();
    }
    model = createTree(branches, width, theme);
    scene.add(model.tree);
    const { height } = model;
    Object.assign(camera, {
      left: -width / 2,
      right: width / 2,
      top: height / 2,
      bottom: -height / 2,
    });
    renderer.setSize(width, height, false);
    draw(angle);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  return {
    canvas,
    rotate(next: number) {
      angle = next;
      draw(angle);
    },
    approach(index: number, done: () => void) {
      // 减少动态偏好下跳过 620ms 的旋转+推近动画，直接进入近景。
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        done();
        return;
      }
      const start = performance.now();
      function animate(now: number) {
        const t = Math.min(1, Math.max(0, (now - start) / 620));
        // smoothstep 缓动让起步与收尾都平滑。
        draw(angle, t * t * (3 - 2 * t), index);
        if (t < 1) frame = requestAnimationFrame(animate);
        else done();
      }
      frame = requestAnimationFrame(animate);
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      model?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
