// ImageGen 偶尔会把透明棋盘格烘焙进 RGB。本脚本只移除从画布边缘连通的
// 浅灰中性色，并输出带真实 Alpha 的 Web 版门户素材。
import sharp from "sharp";

const input = process.argv[2];
const output = process.argv[3];
if (!input || !output) throw new Error("用法：node scripts/extract-portal-alpha.mjs <input> <output>");

const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const pixelCount = width * height;
const seen = new Uint8Array(pixelCount);
const queue = new Int32Array(pixelCount);
let head = 0;
let tail = 0;

function isCheckerPixel(index) {
  const offset = index * channels;
  const r = data[offset];
  const g = data[offset + 1];
  const b = data[offset + 2];
  return Math.min(r, g, b) > 225 && Math.max(r, g, b) - Math.min(r, g, b) < 10;
}

function enqueue(index) {
  if (index < 0 || index >= pixelCount || seen[index] || !isCheckerPixel(index)) return;
  seen[index] = 1;
  queue[tail++] = index;
}

for (let x = 0; x < width; x++) {
  enqueue(x);
  enqueue((height - 1) * width + x);
}
for (let y = 0; y < height; y++) {
  enqueue(y * width);
  enqueue(y * width + width - 1);
}

while (head < tail) {
  const index = queue[head++];
  const x = index % width;
  const y = Math.floor(index / width);
  if (x > 0) enqueue(index - 1);
  if (x + 1 < width) enqueue(index + 1);
  if (y > 0) enqueue(index - width);
  if (y + 1 < height) enqueue(index + width);
}

const rgba = Buffer.alloc(pixelCount * 4);
for (let index = 0; index < pixelCount; index++) {
  const src = index * channels;
  const dst = index * 4;
  rgba[dst] = data[src];
  rgba[dst + 1] = data[src + 1];
  rgba[dst + 2] = data[src + 2];
  rgba[dst + 3] = seen[index] ? 0 : 255;
}

await sharp(rgba, { raw: { width, height, channels: 4 } })
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .resize(720, 720, {
    fit: "contain",
    kernel: sharp.kernel.lanczos3,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png({ compressionLevel: 9, palette: true })
  .toFile(output);

console.log(`已输出透明门户：${output}`);
