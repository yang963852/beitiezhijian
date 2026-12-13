/** 星图只负责空间排布，不以星球大小、距离或亮度表示书家地位。 */
export interface Point {
  x: number;
  y: number;
}

// 复用同一颗星的纹理，切换语言或返回星图时不会闪动。
function noise(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function starPositions(count: number, overview: boolean, narrow: boolean): Point[] {
  if (count === 1) return [{ x: 50, y: 47 }];
  if (!overview && count <= 12) {
    // 两层错位椭圆给姓名留白。轨道只是背景，只有书家间的实线才表示关系。
    const outer = count <= 7 ? count : Math.ceil(count * 0.65);
    return Array.from({ length: count }, (_, i) => {
      const inner = i >= outer;
      const n = inner ? count - outer : outer;
      if (n === 1) return { x: 50, y: 46 };
      const angle =
        ((inner ? i - outer : i) * Math.PI * 2) / n +
        (n === 2 ? 0 : inner ? Math.PI / 4 : -Math.PI / 2);
      const radius = inner ? 19 : count <= 3 ? 29 : 37;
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
      points.push({
        x: x + (overview ? 1.1 * Math.sin(idx * 4) + (row % 2 ? -1 : 1) : 0),
        y: y + (overview ? ((narrow ? 5 : 11) * Math.sin(idx * 2.35 + 1)) / rows : 0),
      });
    }
  }
  return points;
}

const TAU = 2 * Math.PI;
const hues = ["#a6dece", "#edc994", "#afcdea", "#ffd5b4", "#bfcbb0"];
type Context = CanvasRenderingContext2D;

function glow(c: Context, x: number, y: number, r: number, color: string, alpha: number) {
  const wash = c.createRadialGradient(x, y, 0, x, y, r);
  wash.addColorStop(0, color);
  wash.addColorStop(1, color + "00");
  c.globalAlpha = alpha;
  c.fillStyle = wash;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function galaxy(c: Context, radius: number, seed: number, population: number) {
  const random = noise(seed);
  const hue = hues[seed % hues.length]!;
  c.save();
  c.rotate((random() - 0.5) * 1.18);
  c.scale(1, 0.39 + random() * 0.33);
  c.globalCompositeOperation = "lighter";
  glow(c, 0, 0, radius * 1.4, hue, 0.13);
  glow(c, 0, 0, radius * 0.63, hue, 0.26);
  // 相互缠绕的旋臂由稀疏星尘组成，中心较亮。无持续渲染循环。
  for (let i = 0; i < 1750; i++) {
    const t = random();
    const a = 4.8 * t + ((i % 3) * TAU) / 3 + (random() - 0.5) * 0.86;
    const r = radius * (t + (random() - 0.5) * 0.12);
    const size = 0.36 + random() ** 4 * 1.2;
    c.globalAlpha = (0.18 + random() * 0.65) * (1 - t * 0.84);
    c.fillStyle = i % 4 ? hue : "#fff6d9";
    c.fillRect(Math.cos(a) * r, Math.sin(a) * r, size, size);
  }
  for (let i = 0; i < population; i++) {
    const a = i * 2.4 + seed;
    const r = radius * (0.28 + 0.58 * Math.sqrt((i + 1) / population));
    const x = Math.cos(a) * r,
      y = Math.sin(a) * r;
    glow(c, x, y, 6, hue, 0.65);
    glow(c, x, y, 2.6, "#fff8d4", 1);
  }
  glow(c, 0, 0, 12, "#fff4ca", 0.86);
  c.restore();
}

function planet(c: Context, r: number, seed: number) {
  const random = noise(seed);
  const hue = hues[seed % hues.length]!;
  glow(c, 0, 0, r * 2.5, hue, 0.22);
  c.save();
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.clip();
  c.globalAlpha = 1;
  c.fillStyle = hue;
  c.fillRect(-r, -r, 2 * r, 2 * r);
  c.rotate((random() - 0.5) * 1.5);
  for (let i = 0; i < 85; i++) {
    const y = (random() * 2 - 1) * r;
    c.beginPath();
    c.moveTo(-r, y);
    c.quadraticCurveTo(0, y + random() * r * 0.65, r, y - 2);
    c.lineWidth = random() * 2.4;
    c.strokeStyle = i % 2 ? "#fff9db" : "#193735";
    c.globalAlpha = 0.04 + random() * 0.14;
    c.stroke();
  }
  c.restore();
  const shade = c.createRadialGradient(-0.46 * r, -0.51 * r, 0, 0, 0, r);
  shade.addColorStop(0, "#fffce1ad");
  shade.addColorStop(0.4, "#fffce100");
  shade.addColorStop(0.8, "#06161a96");
  shade.addColorStop(0.97, "#06161ae8");
  shade.addColorStop(1, hue);
  c.globalAlpha = 1;
  c.fillStyle = shade;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
}

export function drawSky(
  canvas: HTMLCanvasElement,
  points: Point[],
  populations: number[] | null,
  ids: string[]
) {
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
  for (let i = 0; i < Math.min(8000, (w * h) / 225); i++) {
    const x = random() * w,
      y = random() * h;
    const size = 0.4 + random() ** 6 * 1.65;
    if (i % 89 === 0) {
      glow(c, x, y, 6, "#a6dece", 0.17);
      c.fillStyle = "#fff6d9";
      c.globalAlpha = 0.55;
      c.fillRect(x - 2.6, y, 5.6, 0.7);
      c.fillRect(x, y - 3, 0.7, 6.6);
    }
    c.globalAlpha = 0.09 + random() * 0.58;
    c.fillStyle = i % 3 ? "#dcece3" : "#f8cf97";
    c.fillRect(x, y, size, size);
  }
  if (!populations && points.length <= 12) {
    c.save();
    c.translate(w / 2, h * 0.46);
    c.scale(w / h, 1);
    glow(c, 0, 0, h / 2, "#79afa5", 0.12);
    for (const radius of [0.12, 0.2, 0.3, 0.38, 0.45, 0.455]) {
      c.globalAlpha = 0.2;
      c.strokeStyle = "#e3cd9a";
      c.lineWidth = 0.6;
      c.beginPath();
      c.arc(0, 0, radius * h, 0, TAU);
      c.stroke();
    }
    c.restore();
  }
  points.forEach((p, i) => {
    const id = ids[i]!;
    const seed = Array.from(id).reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) >>> 0, 1);
    c.save();
    c.translate((p.x * w) / 100, (p.y * h) / 100);
    if (populations) {
      const pop = populations[i]!;
      const radius =
        Math.min(h * 0.29, w / (w < 560 ? 6.4 : 13), 96) *
        (0.72 + Math.min(0.56, Math.sqrt(pop) * 0.16));
      galaxy(c, radius, seed, pop);
    } else {
      planet(c, points.length === 1 ? 32 : w < 470 ? 12 : 17, seed);
    }
    c.restore();
  });
}
