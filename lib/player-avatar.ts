import sharp from "sharp";
import { mkdirSync, writeFileSync } from "fs";
import path from "path";

// 头像缓存目录（frontend/data/ 已被 .gitignore 忽略，不会进 git）
export const CACHE_DIR = path.join(process.cwd(), "data", "avatar-cache");
// 每个上游请求的超时时间：避免某个头像卡住整个浏览器连接池
const UPSTREAM_TIMEOUT = 3500;

export function cacheFilePath(name: string, size: number): string {
  const safe = name.replace(/[^\w-]/g, "_");
  // v5：外层按 Minecraft 模型比例放大为 9×9 视觉尺寸，绕过旧的平面叠加缓存。
  return path.join(CACHE_DIR, `${safe}_v5_${size}.png`);
}

/** 写缓存（失败静默，不影响主流程） */
export function writeCache(file: string, buf: Buffer): void {
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(file, buf);
  } catch { /* 磁盘不可写时跳过缓存 */ }
}

// 从全尺寸皮肤纹理中裁剪头部（基础层 + 帽子层合成），最近邻缩放到 size×size 输出
// 用 sharp 正确解码 PNG（直接读 PNG 字节会被压缩数据干扰，产生乱码噪点头像）
async function cropFace(skinPng: Buffer, size: number): Promise<Buffer> {
  const meta = await sharp(skinPng).metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  if (width < 64 || height < 32) return skinPng; // 异常皮肤直接返回

  // 头部外层从最早的 64x32 经典皮肤布局起就存在；64x64 新格式新增的是
  // 身体/手臂/腿部的第二层。旧逻辑误跳过 64x32 的 (40,8) 区域，导致帽子、
  // 发丝、眼镜等外层消失。按纹理宽度计算缩放倍数，同时兼容 128px 高清皮肤。
  const scale = Math.max(1, Math.floor(width / 64));
  const cell = 8 * scale;
  const faceX = 8 * scale;
  const faceY = 8 * scale;

  // 分别提取内层脸部与头部外层。两层不能先压成同一个 8×8 平面，否则帽子、
  // 发丝和眼镜虽然像素存在，视觉上仍会像单层贴图。
  const basePng = await sharp(skinPng)
    .extract({ left: faceX, top: faceY, width: cell, height: cell })
    .png()
    .toBuffer();

  // 经典与新格式都合成帽子层（头部外层）
  const hatX = 40 * scale;
  const hatY = 8 * scale;
  if (width >= hatX + cell && height >= hatY + cell) {
    const { data: hatData, info: hatInfo } = await sharp(skinPng)
      .extract({ left: hatX, top: hatY, width: cell, height: cell })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let hasVisibleOuterLayer = false;
    for (let i = 3; i < hatData.length; i += hatInfo.channels) {
      if (hatData[i] > 0) {
        hasVisibleOuterLayer = true;
        break;
      }
    }

    if (hasVisibleOuterLayer) {
      // Minecraft 中头部外层立方体边长约为内层的 9/8。二维头像用同一比例模拟：
      // 内层缩至画布的 8/9 并居中，外层保持满画布，从轮廓上明显大一圈。
      const innerSize = Math.max(8, Math.round((size * 8) / 9));
      const innerOffset = Math.floor((size - innerSize) / 2);
      const resizedBase = await sharp(basePng)
        .resize(innerSize, innerSize, { kernel: sharp.kernel.nearest })
        .png()
        .toBuffer();
      const resizedHat = await sharp(hatData, {
        raw: { width: cell, height: cell, channels: hatInfo.channels },
      })
        .resize(size, size, { kernel: sharp.kernel.nearest })
        .png()
        .toBuffer();

      return await sharp({
        create: {
          width: size,
          height: size,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .composite([
          { input: resizedBase, left: innerOffset, top: innerOffset },
          { input: resizedHat, left: 0, top: 0 },
        ])
        .png()
        .toBuffer();
    }
  }

  // 没有有效外层时让内层铺满，避免无帽子皮肤周围出现不必要的透明边。
  return await sharp(basePng)
    .resize(size, size, { kernel: sharp.kernel.nearest })
    .png()
    .toBuffer();
}

/** 本地像素风占位头像：所有上游都失败时兜底，避免 <img> 破图（8x8 简单脸型 → 最近邻放大） */
export async function placeholderFace(size: number): Promise<Buffer> {
  const W = 8;
  const px = Buffer.alloc(W * W * 4);
  const set = (x: number, y: number, r: number, g: number, b: number) => {
    const i = (y * W + x) * 4;
    px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
  };
  // 背景：草绿色（MC 主题）
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) set(x, y, 104, 154, 74);
  // 脸：肤色 4x4
  for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) set(x, y, 245, 222, 179);
  // 眼睛：深色
  set(3, 3, 0, 0, 0); set(4, 3, 0, 0, 0);
  return await sharp(px, { raw: { width: W, height: W, channels: 4 } })
    .resize(Math.max(8, size), Math.max(8, size), { kernel: sharp.kernel.nearest })
    .png()
    .toBuffer();
}

export async function fetchLittleSkinFace(name: string, size: number): Promise<Buffer | null> {
  if (process.env.HFUTMC_UI_DEMO === "1") return null;
  try {
    // 同一个超时信号覆盖角色查询和纹理下载，避免两段请求把等待时间叠加。
    const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT);
    const csl = await fetch(`https://littleskin.cn/csl/${encodeURIComponent(name)}.json`, { signal });
    if (!csl.ok) return null;
    const data = await csl.json();
    const skinHash = data?.skins?.slim || data?.skins?.default;
    if (!skinHash) return null;
    const textureRes = await fetch(`https://littleskin.cn/textures/${skinHash}`, { signal });
    if (!textureRes.ok) return null;
    return cropFace(Buffer.from(await textureRes.arrayBuffer()), size);
  } catch {
    return null;
  }
}

export async function fetchMinotarFace(name: string, size: number): Promise<Buffer | null> {
  if (process.env.HFUTMC_UI_DEMO === "1") return null;
  try {
    const res = await fetch(`https://minotar.net/avatar/${encodeURIComponent(name)}/${size}`, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

