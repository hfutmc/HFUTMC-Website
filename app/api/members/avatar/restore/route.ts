import { NextRequest } from "next/server";
import { getDb, execute, queryOne, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

// POST /api/members/avatar/restore — 回退到头像使用记录中的某一项
// body: { history_id: number }
// 将该记录对应的头像（自定义图片 URL 或空 = LittleSkin 角色模型头像）设为当前头像
export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  const body = await req.json().catch(() => ({}));
  const historyId = Number(body?.history_id);
  if (!historyId) return err("参数错误", 400);

  const db = await getDb();
  const rec = queryOne(
    db,
    "SELECT id, user_id, avatar_url FROM avatar_history WHERE id = ? AND user_id = ?",
    [historyId, user.user_id],
  );
  if (!rec) return err("记录不存在", 404);

  execute(db, "UPDATE profiles SET avatar_url = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?", [rec.avatar_url, user.user_id]);
  saveDbSync();

  return ok({ avatar_url: rec.avatar_url });
}
