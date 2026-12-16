/** 星图只负责空间排布，不以星球大小、距离或亮度表示书家地位。 */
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

// 墨色和方位只随 ID 变化，切换语言、选中书家时保持不变。
export function starStyle(id: string, population: number) {
  const seed = Array.from(id).reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0, 1);
  return {
    "--turn": ((seed * 137) % 360) + "deg",
    "--hue": ((seed * 19) % 41) - 15 + "deg",
    "--weight": Math.min(1.28, 0.8 + Math.sqrt(population) * 0.12),
  };
}

// 盘面的同心刻度只作衬底；跨节点连线由 SVG 根据有出处的关系单独绘制。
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

  const random = noise(1024);
  c.strokeStyle = c.fillStyle = "#b18a4e";
  for (let i = 0; i < Math.min(4500, (w * h) / 610); i++) {
    const x = random() * w,
      y = random() * h;
    const r = 0.45 + random() ** 5 * 1.25;
    c.globalAlpha = 0.12 + random() * 0.45;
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

  const radius = Math.min(w, h) * 0.47;
  c.translate(w / 2, h * 0.48);
  c.lineWidth = 0.8;
  for (const scale of [0.22, 0.55, 0.8, 0.95, 1, 1.43, 1.85]) {
    c.globalAlpha = scale === 1 ? 0.41 : 0.21;
    c.beginPath();
    c.arc(0, 0, radius * scale, 0, TAU);
    c.stroke();
  }
  c.globalAlpha = 0.38;
  c.beginPath();
  for (let i = 0; i < 180; i++) {
    const angle = (TAU * i) / 180;
    const x = Math.cos(angle),
      y = Math.sin(angle);
    const inner = radius * (i % 5 ? 0.98 : 0.95);
    c.moveTo(inner * x, inner * y);
    c.lineTo(radius * x, radius * y);
  }
  c.stroke();
}
