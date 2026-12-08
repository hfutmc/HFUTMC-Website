import { getPlayerSkin } from "@/lib/skin";

// GET /api/skin/[name] — 玩家完整皮肤 PNG（同源代理）
// ?download=1 时以附件形式下载，响应头带 X-Skin-Model 标记 slim/default
export async function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const { searchParams } = new URL(request.url);
  const download = searchParams.get("download") === "1";

  const info = await getPlayerSkin(name);
  if (!info.found || !info.png) {
    return new Response(null, { status: 404 });
  }

  const headers: Record<string, string> = {
    "Content-Type": info.contentType || "image/png",
    "Cache-Control": "public, max-age=3600, s-maxage=86400",
  };
  if (info.model) headers["X-Skin-Model"] = info.model;
  if (download) {
    // 文件名安全化：只保留字母数字下划线
    const safe = name.replace(/[^\w-]/g, "_");
    headers["Content-Disposition"] = `attachment; filename="skin_${safe}.png"`;
  }

  return new Response(new Uint8Array(info.png), { headers });
}
