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
    }
  }
  tube.computeVertexNormals();
  return tube;
}

function spine(y: number) {
  return new Vector3(13 * Math.sin(y / 73) - 5 * Math.sin(y / 29), y, 8 * Math.sin(y / 56));
}

/** 把所有枝干烘焙成一个网格：材质相同，合批后每帧只需一次绘制调用。 */
function mergeLimbs(meshes: Mesh<BufferGeometry, MeshStandardMaterial>[]): BufferGeometry {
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
  let vertexOffset = 0;
  let indexOffset = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute("position");
    const normalAttr = geometry.getAttribute("normal");
    const index = geometry.getIndex();
    const matrix = mesh.matrixWorld;
    normalMatrix.getNormalMatrix(matrix);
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
      mesh.material.color.toArray(colors, offset);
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

export function createTree(branches: Branch[], width: number, theme: TimelineTheme) {
  const tree = new Group();
  const height = treeHeight(branches.length);
  const ink = new MeshStandardMaterial({
    color: new Color(theme.ink).lerp(new Color(theme.ink3), 0.36),
  });
  const leaf = new MeshStandardMaterial({ color: theme.ink3 });
  const cinnabar = new MeshStandardMaterial({ color: theme.accent });
  const pale = new MeshStandardMaterial({
    color: new Color(theme.accent).lerp(new Color(theme.surface), 0.36),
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
  const r = Math.min(16, width * 0.029);
  limb(
    tree,
    Array.from({ length: 38 }, (_, i) => spine(16 + (i * (height - 29)) / 37)),
    r,
    0.28,
    100
  );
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
  const tips = branches.map(({ works }, i) => {
    const y =
      branches.length === 1 ? height * 0.51 : 82 + (i * (height - 132)) / (branches.length - 1);
    const base = spine(y - 32);
    const group = new Group();
    group.position.copy(base);
    const angle = (i % 2 ? 0 : Math.PI) + 0.72 * Math.sin(i * 5.1);
    group.rotation.y = angle;
    tree.add(group);
    const length =
      Math.max(22, Math.min(325, width * 0.5 - (width < 560 ? 113 : 196))) *
      (0.84 + 0.14 * Math.sin(i * 2.1));
    const point = (t: number) =>
      new Vector3(
        length * t,
        32 * (1 - (1 - t) ** (2.2 + 1.1 * Math.sin(i))) +
          Math.sin(9 * t + i) * Math.min(8, length / 18) * Math.sin(t * Math.PI),
        Math.sin(t * 5) * length * 0.045
      );
    limb(
      group,
      Array.from({ length: 10 }, (_, j) => point(j / 9)),
      Math.min(5.2, r * 0.32, r * (1.08 - y / height)),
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
      const bud = (i + j) % 3 !== 1;
      if (bud) {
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
  const geometry = mergeLimbs(limbs);
  for (const mesh of limbs) {
    mesh.removeFromParent();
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
  const renderer = new WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const light = new DirectionalLight(0xfff3db, 1.2);
  light.position.set(-4, 6, 5);
  scene.add(light, new AmbientLight(0xffffff, 2.55));
  const buttons = Array.from(host.querySelectorAll("button"));
  let model: ReturnType<typeof createTree> | undefined;
  let angle = initialAngle,
    frame = 0;
  const center = new Vector3();
  const target = new Vector3();
  const world = new Vector3();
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
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        done();
        return;
      }
      const start = performance.now();
      function animate(now: number) {
        const t = Math.min(1, Math.max(0, (now - start) / 620));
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
