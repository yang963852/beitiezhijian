/**
 * 书家星图的纯绘制工具：节点排布、按 ID 稳定的墨色与画布底纹。
 *
 * 约定：星点的大小、距离和亮度都不表示书家地位；关系连线由 StarAtlas 用
 * SVG 单独绘制，只连两端都有关系级出处的记录。所有坐标均为百分比（0–100），
 * 便于在任意容器尺寸下复用同一套排布与测试。
 */

/** 星图平面上的百分比坐标点。 */
export interface Point {
  x: number;
  y: number;
}

// 固定星屑的随机序列，重绘时不闪动。
function noise(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * 计算星点位置：单朝近景人数少时排成两层错位椭圆给姓名留白；人数多或
 * 总览时按行排成错落的带状星河，窄屏每行最多 3 个、宽屏 6 个。
 * 左右保留题签边距，避免长朝代名或书名被裁切。
 */
export function starPositions(count: number, overview: boolean, narrow: boolean): Point[] {
  if (count === 1) return [{ x: 50, y: 47 }];
  if (!overview && count <= (narrow ? 7 : 12)) {
    // 两层错位椭圆给姓名留白。轨道只是背景，只有书家间的实线才表示关系。
    const outer = count <= 7 ? count : Math.ceil(count * 0.65);
    return Array.from({ length: count }, (_, i) => {
      const inner = i >= outer;
      const n = inner ? count - outer : outer;
      if (n === 1) return { x: 50, y: 46 };
      const angle =
        ((inner ? i - outer : i) * Math.PI * 2) / n +
        (n === 2 ? 0 : inner ? Math.PI / 4 : -Math.PI / 2);
      const radius = inner ? 19 : count <= 3 ? 29 : narrow ? 34 : 37;
      return { x: 50 + radius * Math.cos(angle), y: 46 + (radius + 1) * Math.sin(angle) };
    });
  }
  // 多星系沿错落的带状星河排列。以后单朝书家增多也能自动分行。
  const rows = Math.ceil(count / (narrow ? 3 : 6));
  const points: Point[] = [];
  for (let row = 0; row < rows; row++) {
    const start = Math.round((row * count) / rows);
    const size = Math.round(((row + 1) * count) / rows) - start;
    for (let col = 0; col < size; col++) {
      const idx = start + col;
      const x = ((col + 0.5) * 100) / size;
      const y = ((row + 0.4) * 100) / rows;
      const drift = overview ? 1.1 * Math.sin(idx * 4) + (row % 2 ? -1 : 1) : 0;
      // 留足半个题签的宽度，避免首尾列的长朝代名被裁掉。
      const margin = narrow ? 15 : 8;
      points.push({
        x: Math.min(100 - margin, Math.max(margin, x + drift)),
        y: y + (overview ? ((narrow ? 4 : 7) * Math.sin(idx * 2.35 + 1)) / rows : 0),
      });
    }
  }
  return points;
}

const TAU = 2 * Math.PI;

/**
 * 生成节点内联 CSS 变量：--turn / --hue 只由 ID 哈希决定，切换语言或选中
 * 书家时墨色与朝向保持不变；--weight 随星系数增长但封顶，避免大朝代压小星点。
 */
export function starStyle(id: string, population: number) {
  const seed = Array.from(id).reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0, 1);
  return {
    "--turn": ((seed * 137) % 360) + "deg",
    "--hue": ((seed * 19) % 41) - 15 + "deg",
    "--weight": Math.min(1.28, 0.8 + Math.sqrt(population) * 0.12),
  };
}

/**
 * 在画布上绘制星空底纹与星盘同心刻度。只作视觉衬底，不承载数据；跨节点
 * 连线由 SVG 根据有出处的关系单独绘制。DPR 封顶 2 且按画布长边限制尺寸，
 * 避免大屏下像素缓冲超出浏览器限制。
 */
export function drawSky(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(2, window.devicePixelRatio, 4096 / Math.max(w, h));
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const c = canvas.getContext("2d");
  if (!c) return;
  c.scale(ratio, ratio);

  // 固定种子星屑：同一尺寸下每次重绘布局一致，不会闪烁。
  const random = noise(1024);
  c.strokeStyle = c.fillStyle = "#b18a4e";
  for (let i = 0; i < Math.min(4500, (w * h) / 610); i++) {
    const x = random() * w,
      y = random() * h;
    const r = 0.45 + random() ** 5 * 1.25;
    c.globalAlpha = 0.12 + random() * 0.34;
    c.beginPath();
    if (i % 31 === 0) {
      c.moveTo(x, y - 5);
      c.quadraticCurveTo(x + 0.5, y, x + 4, y);
      c.quadraticCurveTo(x, y, x, y + 5);
      c.quadraticCurveTo(x - 0.5, y, x - 4, y);
      c.quadraticCurveTo(x, y, x, y - 5);
    } else {
      c.arc(x, y, r, 0, TAU);
    }
    c.fill();
  }

  // 以画布中心为圆心的星盘刻度：七个同心圆中主圈最实，外圈只作氛围。
  const radius = Math.min(w, h) * 0.47;
  c.translate(w / 2, h * 0.48);
  c.lineWidth = 0.8;
  for (const scale of [0.22, 0.55, 0.8, 0.95, 1, 1.43, 1.85]) {
    c.globalAlpha = scale === 1 ? 0.41 : 0.21;
    c.beginPath();
    c.arc(0, 0, radius * scale, 0, TAU);
    c.stroke();
  }
  // 外圈借二十八宿的数目划分装饰性刻度，不对应实际星宿位置或朝代时长。
  const divisions = 28;
  const ticks = divisions * 6;
  c.globalAlpha = 0.45;
  c.beginPath();
  for (let i = 0; i < ticks; i++) {
    const angle = (TAU * i) / ticks;
    const x = Math.cos(angle),
      y = Math.sin(angle);
    const inner = radius * (i % 6 ? 0.98 : 0.95);
    c.moveTo(inner * x, inner * y);
    c.lineTo(radius * x, radius * y);
  }
  c.stroke();
  c.globalAlpha = 0.18;
  c.beginPath();
  for (let i = 0; i < divisions; i++) {
    const angle = (TAU * i) / divisions;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    c.moveTo(x * 0.22, y * 0.22);
    c.lineTo(x * 0.95, y * 0.95);
  }
  c.stroke();
}
