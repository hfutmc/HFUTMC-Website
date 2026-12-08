import { existsSync, readFileSync } from "node:fs";
import { cacheFilePath, fetchLittleSkinFace, fetchMinotarFace, placeholderFace, writeCache } from "@/lib/player-avatar";

const PNG_HEADERS = {
  "Content-Type": "image/png",
  // 浏览器只缓存 10 分钟：修 bug 后不用等一天才能看到新头像；CDN 可缓存 1 天
  "Cache-Control": "public, max-age=600, s-maxage=86400",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const { name } = await params;
  const { searchParams } = new URL(request.url);
  // 限制输出尺寸，避免异常参数制造超大图片或大量无意义缓存文件。
  const requestedSize = parseInt(searchParams.get("size") || "64", 10);
  const size = Math.max(16, Math.min(512, Number.isFinite(requestedSize) ? requestedSize : 64));

  // 0. 磁盘缓存命中：直接返回（避免每次实时请求 LittleSkin）
  const cacheFile = cacheFilePath(name, size);
  if (existsSync(cacheFile)) {
    try {
      return new Response(readFileSync(cacheFile), { headers: PNG_HEADERS });
    } catch { /* 缓存文件损坏则重新拉取 */ }
  }

  // 1. LittleSkin 与正版头像源并行请求；优先采用 LittleSkin 的双层角色头像。
  const [littleSkinFace, minotarFace] = await Promise.all([
    fetchLittleSkinFace(name, size),
    fetchMinotarFace(name, size),
  ]);
  const upstreamFace = littleSkinFace || minotarFace;
  if (upstreamFace) {
    writeCache(cacheFile, upstreamFace);
    return new Response(new Uint8Array(upstreamFace), { headers: PNG_HEADERS });
  }

  // 2. 本地占位图兜底：玩家在全部上游都不存在/不可达时，返回生成的占位头像并缓存（永不破图）
  try {
    const face = await placeholderFace(size);
    writeCache(cacheFile, face);
    return new Response(new Uint8Array(face), { headers: PNG_HEADERS });
  } catch {
    return new Response(null, { status: 404 });
  }
}
