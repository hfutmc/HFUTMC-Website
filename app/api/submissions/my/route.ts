import { NextRequest } from "next/server";
import { getDb, queryAll } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

// GET /api/submissions/my — 当前用户查看自己的投稿
export async function GET(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const items = queryAll(
      db,
      "SELECT * FROM activity_submissions WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC",
      [user.user_id],
    );

    return ok({ items, total: items.length });
  } catch (e: any) {
    return err(e.message || "获取我的投稿失败", 500);
  }
}
