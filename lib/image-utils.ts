import sharp from "sharp";

// 常见图片格式的魔数字节签名
const MAGIC_BYTES: Record<string, number[]> = {
  png:     [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
  jpg:     [0xFF, 0xD8, 0xFF],
  gif:     [0x47, 0x49, 0x46, 0x38], // GIF8
  webp:    [0x52, 0x49, 0x46, 0x46], // RIFF....WEBP
};

const AVATAR_MAX_DIM = 512;   // 头像最大宽高
const AVATAR_OUTPUT_SIZE = 256; // 重编码后统一尺寸

/**
 * 通过魔数字节验证文件是否为真实图片（而非仅信任 MIME 类型）
 */
export function detectImageType(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;

  const head = Array.from(buffer.slice(0, 8));

  // PNG: 8 bytes
  if (MAGIC_BYTES.png.every((b, i) => head[i] === b)) return "png";

  // JPEG: 3 bytes
  if (MAGIC_BYTES.jpg.every((b, i) => head[i] === b)) return "jpg";

  // GIF: 4 bytes (GIF8)
  if (MAGIC_BYTES.gif.every((b, i) => head[i] === b)) return "gif";

  // WebP: RIFF + 4 bytes + WEBP
  if (
    MAGIC_BYTES.webp.every((b, i) => head[i] === b) &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  ) {
    return "webp";
  }

  return null;
}

/**
 * 头像安全重编码：
 * 1. 剥离所有元数据（EXIF、XMP、ICC 等，可含 XSS 载荷）
 * 2. 缩放至统一尺寸
 * 3. 输出为 PNG 格式
 * 4. 若输入尺寸过大则拒绝
 */
export async function reencodeAvatar(buffer: Buffer): Promise<Buffer> {
  const image = sharp(buffer, { limitInputPixels: 50_000_000 }); // ~50MP 上限，防解压炸弹

  const meta = await image.metadata();
  if (!meta.width || !meta.height) {
    throw new Error("无法解析图片尺寸");
  }

  if (meta.width > AVATAR_MAX_DIM || meta.height > AVATAR_MAX_DIM) {
    throw new Error(`图片尺寸过大（${meta.width}x${meta.height}），最大支持 ${AVATAR_MAX_DIM}x${AVATAR_MAX_DIM}`);
  }

  // 可能有动画的 GIF 只取首帧；缩放到统一尺寸；输出 PNG 剥离所有元数据
  return image
    .resize(AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE, { fit: "cover", withoutEnlargement: true })
    .png({ palette: true })
    .toBuffer();
}
