// 活动勋章生成器：为每个小游戏生成 50x50 像素勋章（参与 + 金/银/铜 名次章）
// 输出到 public/medals/{slug}/{participation|gold|silver|bronze}.png
// 运行：node scripts/generate-medals.mjs
import sharp from "sharp";
import fs from "fs";
import path from "path";

const SIZE = 50;
const OUT_DIR = path.join(process.cwd(), "public", "medals");

// ===== 像素画布 =====
function createCanvas() {
  return { buf: new Uint8Array(SIZE * SIZE * 4), set: [] };
}
function px(c, x, y, [r, g, b, a = 255]) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  if (c.buf[i + 3] === 0) c.buf[i + 3] = 255; // 已绘制区域不被后续透明覆盖
  c.buf[i] = r; c.buf[i + 1] = g; c.buf[i + 2] = b; c.buf[i + 3] = a;
}
function line(c, x0, y0, x1, y1, col) {
  // 布雷森汉姆直线
  let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  let sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  while (true) {
    px(c, x0, y0, col);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function fillCircle(c, cx, cy, r, col) {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r + 0.5) px(c, x, y, col);
    }
}
function ring(c, cx, cy, r, col) {
  for (let y = cy - r - 1; y <= cy + r + 1; y++)
    for (let x = cx - r - 1; x <= cx + r + 1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d > r - 1.2 && d <= r + 0.5) px(c, x, y, col);
    }
}
function rect(c, x, y, w, h, col) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px(c, i, j, col);
}

// ===== 勋章形状（每个游戏主题一种特色形状） =====
// 所有形状以中心 (0,0) 归一化，半径 r；返回点是否落在形状内
function inTriN(dx, dy, r) {
  // 正三角：顶点 (0,-r)，底边 y=0.6r
  if (dy < -r || dy > 0.6 * r) return false;
  const hw = (r * (dy + r)) / (r + 0.6 * r);
  return Math.abs(dx) <= hw;
}
function inShape(shape, dx, dy, r) {
  switch (shape) {
    case "circle":
      return Math.hypot(dx, dy) <= r;
    case "square":
      return Math.abs(dx) <= r && Math.abs(dy) <= r;
    case "diamond":
      return Math.abs(dx) + Math.abs(dy) <= r * 1.4;
    case "hex": {
      // 扁平六边形
      const h = r * 0.75, w = r * 0.87, e = r * 0.4;
      if (Math.abs(dy) > h) return false;
      if (Math.abs(dy) <= e) return Math.abs(dx) <= w;
      return Math.abs(dx) <= (w * (h - Math.abs(dy))) / (h - e);
    }
    case "shield": {
      // 上半圆 + 下半收尖（盾牌）
      if (dy < -0.75 * r) return false;
      if (dy <= 0.3 * r) return Math.hypot(dx, dy + 0.05 * r) <= 0.6 * r;
      const hw = (r * 0.58 * (1.05 * r - dy)) / (0.75 * r);
      return dy <= 1.05 * r && Math.abs(dx) <= hw;
    }
    case "tri":
      return inTriN(dx, dy, r);
    case "star":
      // 六芒星：正三角 ∪ 倒三角
      return inTriN(dx, dy, r) || inTriN(dx, -dy, r);
    default:
      return Math.hypot(dx, dy) <= r;
  }
}
// 填充形状主体
function drawShape(c, shape, cx, cy, r, fillCol) {
  for (let y = Math.floor(cy - r * 1.1); y <= cy + r * 1.1; y++)
    for (let x = Math.floor(cx - r * 1.1); x <= cx + r * 1.1; x++) {
      if (inShape(shape, x - cx, y - cy, r)) px(c, x, y, fillCol);
    }
}
// 形状描边：区域内、四邻域存在区域外的像素着边色
function strokeShape(c, shape, cx, cy, r, edgeCol) {
  for (let y = Math.floor(cy - r * 1.1); y <= cy + r * 1.1; y++)
    for (let x = Math.floor(cx - r * 1.1); x <= cx + r * 1.1; x++) {
      const dx = x - cx, dy = y - cy;
      if (!inShape(shape, dx, dy, r)) continue;
      const out =
        !inShape(shape, dx + 1, dy, r) ||
        !inShape(shape, dx - 1, dy, r) ||
        !inShape(shape, dx, dy + 1, r) ||
        !inShape(shape, dx, dy - 1, r);
      if (out) px(c, x, y, edgeCol);
    }
}

// ===== 勋章模板 =====
// 名次配色
const VARIANT = {
  gold: { medal: [246, 196, 69], medalDark: [168, 121, 29], ribbon: [192, 57, 43], stars: 3 },
  silver: { medal: [215, 219, 224], medalDark: [138, 145, 155], ribbon: [192, 57, 43], stars: 2 },
  bronze: { medal: [224, 144, 82], medalDark: [160, 95, 42], ribbon: [192, 57, 43], stars: 1 },
  participation: { medal: [91, 155, 213], medalDark: [47, 84, 148], ribbon: [47, 111, 186], stars: 0 },
};
const EDGE = [44, 32, 20]; // 深色描边
const CORE = [255, 243, 214]; // 内芯浅色

function drawMedal(icon, variant, shape) {
  const c = createCanvas();
  const V = VARIANT[variant];
  const cy = 19; // 主体中心（上移留绶带空间）
  const R = 18; // 主体半径

  // 1. 底部绶带（名次/参与色）
  rect(c, 0, 39, SIZE, 11, V.ribbon);
  rect(c, 0, 39, SIZE, 1, [30, 20, 12]); // 绶带上缘深色线
  px(c, 0, 39, EDGE); px(c, SIZE - 1, 39, EDGE);
  // 绶带上的星/装饰
  if (V.stars > 0) {
    // 金 3 星 / 银 2 星 / 铜 1 星，2x2 像素星
    const n = V.stars;
    for (let i = 0; i < n; i++) {
      const sx = 25 - (n * 5) / 2 + i * 5;
      rect(c, Math.round(sx), 43, 2, 2, [255, 243, 214]);
    }
  } else {
    // 参与章：绶带中央小菱形
    px(c, 25, 44, [255, 243, 214]); px(c, 24, 43, [255, 243, 214]); px(c, 26, 43, [255, 243, 214]);
    px(c, 25, 42, [255, 243, 214]); px(c, 24, 45, [255, 243, 214]); px(c, 26, 45, [255, 243, 214]);
  }

  // 2. 顶部挂环
  ring(c, 25, 2, 2, EDGE);

  // 3. 主题形状主体（深描边 + 名次色填充）
  drawShape(c, shape, 25, cy, R, V.medal);
  strokeShape(c, shape, 25, cy, R, EDGE);
  strokeShape(c, shape, 25, cy, R, V.medalDark); // 主体内侧暗色描边（立体感）
  // 4. 内芯（同形状缩小，浅色）
  const rc = Math.round(R * 0.66);
  drawShape(c, shape, 25, cy, rc, CORE);
  strokeShape(c, shape, 25, cy, rc, EDGE);

  // 5. 游戏图标（12x12 局部坐标 → 全局 x:19..30, y:cy-6..cy+5）
  const t = (lx, ly) => [19 + lx, cy - 6 + ly];
  drawIcon(c, t, icon);

  return c.buf;
}

// ===== 20 个游戏图标（12x12 局部网格） =====
const P = { B: [44, 32, 20], W: [255, 255, 255], R: [224, 91, 79], G: [122, 194, 76], Y: [240, 200, 80], O: [232, 150, 58], A: [138, 106, 61], C: [127, 179, 217], S: [200, 205, 212], D: [106, 118, 130], N: [170, 121, 74], T: [90, 107, 122] };

function drawIcon(c, t, icon) {
  const L = (x0, y0, x1, y1, col) => line(c, ...t(x0, y0), ...t(x1, y1), col);
  const R = (x, y, w, h, col) => rect(c, ...t(x, y), w, h, col);
  const Cc = (cx, cy, r, col) => fillCircle(c, ...t(cx, cy), r, col);
  const Rg = (cx, cy, r, col) => ring(c, ...t(cx, cy), r, col);
  switch (icon) {
    case "backstab": // 背刺：斜匕首
      L(3, 9, 10, 2, P.W); L(2, 9, 4, 9, P.B); L(1, 10, 2, 9, P.B); L(4, 6, 6, 8, P.B);
      break;
    case "chicken": // 吃鸡：鸡头
      Cc(5, 7, 3, P.O); L(3, 4, 4, 2, P.R); L(5, 4, 5, 1, P.R); L(8, 6, 9, 5, P.R); px(c, ...t(4, 6), P.B); px(c, ...t(6, 6), P.B);
      break;
    case "virus": // 生化追击：病毒球 + 刺
      Cc(6, 6, 4, P.G); L(6, 0, 6, 3, P.G); L(6, 9, 6, 12, P.G); L(0, 6, 3, 6, P.G); L(9, 6, 12, 6, P.G);
      Cc(5, 5, 1, P.B); Cc(7, 7, 1, P.B); px(c, ...t(5, 8), P.W);
      break;
    case "exorcism": // 驱魔传：符咒
      Rg(6, 6, 3, P.Y); L(4, 4, 8, 8, P.Y); L(4, 8, 8, 4, P.Y); L(6, 0, 6, 3, P.Y); L(6, 9, 6, 12, P.Y);
      break;
    case "dreamland": // 夢樂園1930：摩天轮
      Rg(6, 5, 3, P.N); L(6, 5, 2, 2, P.N); L(6, 5, 10, 2, P.N); L(6, 5, 2, 8, P.N); L(6, 5, 10, 8, P.N);
      R(4, 9, 4, 2, P.N); px(c, ...t(6, 4), P.B);
      break;
    case "bedwars": // 起床战争：床
      R(2, 5, 8, 5, P.S); R(2, 3, 3, 2, P.W); L(2, 2, 2, 11, P.B); px(c, ...t(9, 5), P.B); px(c, ...t(9, 6), P.B);
      break;
    case "hideseek": // 躲猫猫：问号
      Rg(5, 4, 3, P.C); L(5, 7, 5, 9, P.C); Cc(5, 11, 1, P.C);
      break;
    case "backstab2": // 背刺（改版）：匕首 + 标记
      L(3, 9, 10, 2, P.W); L(2, 9, 4, 9, P.B); L(4, 6, 6, 8, P.B); L(9, 10, 11, 10, P.R);
      break;
    case "bingo": // Bingo：字母 B
      L(3, 2, 3, 10, P.R); R(4, 2, 3, 3, P.R); R(4, 6, 3, 3, P.R);
      break;
    case "blockhideseek": // 方块躲猫猫
      R(3, 3, 5, 5, P.C); L(3, 5, 8, 5, P.B); L(5, 3, 5, 8, P.B); px(c, ...t(5, 6), P.B);
      break;
    case "sprinter": // 短跑赛手：旗帜
      L(3, 2, 3, 10, P.A); L(4, 2, 8, 4, P.R); L(4, 2, 4, 5, P.R); L(4, 5, 8, 4, P.R);
      break;
    case "pillars": // 柱联壁合：双柱 + 横梁
      R(1, 2, 9, 1, P.D); R(2, 3, 2, 7, P.S); R(7, 3, 2, 7, P.S); R(1, 10, 9, 1, P.D);
      break;
    case "wouldyourather": // 你宁愿：双问号
      Rg(3, 4, 2, P.Y); Rg(8, 4, 2, P.Y); px(c, ...t(3, 8), P.Y); px(c, ...t(8, 8), P.Y);
      break;
    case "werewolf": // 暴民狼人杀：狼头
      Cc(6, 7, 4, P.D); L(2, 4, 4, 1, P.D); L(10, 4, 8, 1, P.D); px(c, ...t(4, 6), P.Y); px(c, ...t(7, 6), P.Y); L(5, 10, 7, 10, P.B);
      break;
    case "archery": // 怪物弓箭：弓
      Rg(6, 6, 4, P.N); L(3, 2, 3, 10, P.W);
      break;
    case "buildguess": // 你建我猜：砖墙
      R(2, 2, 8, 8, P.N); L(2, 5, 10, 5, P.B); L(6, 2, 6, 5, P.B); L(2, 8, 10, 8, P.B);
      break;
    case "pirate": // 海盗炮艇：船 + 炮管
      R(2, 7, 8, 2, P.T); L(2, 9, 11, 9, P.B); R(8, 3, 3, 2, P.B); Cc(9, 4, 1, P.Y);
      break;
    case "bingo12111": // Bingo 1.21.11：B + 1
      L(2, 3, 2, 9, P.R); R(3, 3, 2, 2, P.R); R(3, 6, 2, 2, P.R); L(8, 2, 8, 9, P.R); px(c, ...t(8, 10), P.R);
      break;
    case "party": // 小游戏派对：派对帽
      L(4, 3, 8, 8, P.R); L(4, 3, 2, 8, P.Y); Cc(8, 8, 1, P.G); L(2, 9, 9, 9, P.R);
      break;
    case "chameleon": // 变色龙
      Cc(7, 7, 3, P.G); L(2, 9, 4, 7, P.G); Cc(8, 5, 1, P.B); L(5, 3, 8, 4, P.G); px(c, ...t(8, 5), P.W);
      break;
    default:
      Cc(6, 6, 4, P.S); Rg(6, 6, 4, P.B);
  }
}

// ===== 游戏清单（去重后 20 个） =====
const GAMES = [
  { name: "背刺", slug: "backstab", icon: "backstab", shape: "tri" },
  { name: "吃鸡", slug: "chicken-dinner", icon: "chicken", shape: "circle" },
  { name: "生化追击", slug: "biohazard-chase", icon: "virus", shape: "hex" },
  { name: "驱魔传", slug: "exorcism", icon: "exorcism", shape: "diamond" },
  { name: "夢樂園1930", slug: "dreamland-1930", icon: "dreamland", shape: "circle" },
  { name: "起床战争", slug: "bed-wars", icon: "bedwars", shape: "square" },
  { name: "躲猫猫（改版）", slug: "hide-and-seek-v2", icon: "hideseek", shape: "circle" },
  { name: "背刺（改版）", slug: "backstab-v2", icon: "backstab2", shape: "tri" },
  { name: "Bingo", slug: "bingo", icon: "bingo", shape: "square" },
  { name: "方块躲猫猫（改版）", slug: "block-hide-seek-v2", icon: "blockhideseek", shape: "square" },
  { name: "短跑赛手/冲刺赛手", slug: "sprinter", icon: "sprinter", shape: "shield" },
  { name: "柱联壁合", slug: "pillars", icon: "pillars", shape: "diamond" },
  { name: "你宁愿", slug: "would-you-rather", icon: "wouldyourather", shape: "star" },
  { name: "暴民狼人杀", slug: "mob-werewolf", icon: "werewolf", shape: "hex" },
  { name: "怪物弓箭大作战", slug: "monster-archery", icon: "archery", shape: "tri" },
  { name: "你建我猜/建筑战争重制版", slug: "build-guess", icon: "buildguess", shape: "square" },
  { name: "海盗炮艇战/狡猾炮手", slug: "pirate-cannon", icon: "pirate", shape: "shield" },
  { name: "Bingo 1.21.11", slug: "bingo-12111", icon: "bingo12111", shape: "square" },
  { name: "小游戏派对", slug: "minigame-party", icon: "party", shape: "star" },
  { name: "变色龙躲猫猫", slug: "chameleon-hide-seek", icon: "chameleon", shape: "circle" },
];

// ===== 生成 =====
fs.mkdirSync(OUT_DIR, { recursive: true });
let total = 0;
for (const g of GAMES) {
  const dir = path.join(OUT_DIR, g.slug);
  fs.mkdirSync(dir, { recursive: true });
  for (const v of ["participation", "gold", "silver", "bronze"]) {
    const buf = drawMedal(g.icon, v, g.shape);
    await sharp(Buffer.from(buf), { raw: { width: SIZE, height: SIZE, channels: 4 } })
      .png()
      .toFile(path.join(dir, `${v}.png`));
    total++;
  }
  console.log(`✓ ${g.name} (${g.slug})`);
}
console.log(`共生成 ${total} 枚勋章 → public/medals/`);
