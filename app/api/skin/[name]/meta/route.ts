import { getPlayerSkin } from "@/lib/skin";
import { ok } from "@/lib/response";

// GET /api/skin/[name]/meta — 查询玩家皮肤元信息（是否存在 + 模型类型）
// 3D 预览组件用：skinUrl 为同源皮肤代理地址，可直接加载
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const info = await getPlayerSkin(name);

  if (!info.found) {
    return ok({ found: false });
  }
  return ok({
    found: true,
    model: info.model,
    skinUrl: `/api/skin/${encodeURIComponent(name)}`,
  });
}
