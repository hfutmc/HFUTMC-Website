import { NextRequest } from "next/server";
import { getDb, queryAll } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

// GET /api/members/avatar/history — 当前用户头像使用记录（倒序，最多 50 条）
export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  const db = await getDb();
  const rows = queryAll(
    db,
    `SELECT MAX(id) AS id, avatar_url, source, MAX(created_at) AS created_at
     FROM avatar_history
     WHERE user_id = ?
     GROUP BY avatar_url, source
     ORDER BY id DESC
     LIMIT 50`,
    [user.user_id],
  );
  return ok({
    items: rows.map((r) => ({
      id: r.id,
      avatar_url: r.avatar_url,
      source: r.source,
      created_at: r.created_at,
    })),
  });
}
