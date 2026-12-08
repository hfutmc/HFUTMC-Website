import { NextRequest } from "next/server";
import { getDb, queryAll, queryOne } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

// GET /api/user/balance — 获取当前用户积分余额和流水
export async function GET(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();

    const profile = queryOne(db, "SELECT points FROM profiles WHERE user_id = ?", [user.user_id]);
    const balance = profile?.points ?? 0;

    const logs = queryAll(
      db,
      "SELECT * FROM points_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
      [user.user_id]
    );

    const claims = queryAll(
      db,
      `SELECT c.*, p.name as prize_name, p.image_url as prize_image
       FROM prize_claims c
       JOIN prize_inventory p ON c.prize_id = p.id
       WHERE c.user_id = ? AND c.deleted_at IS NULL
       ORDER BY c.claimed_at DESC LIMIT 20`,
      [user.user_id]
    );

    return ok({ balance, logs, claims });
  } catch (e: any) {
    return err(e.message || "获取积分信息失败");
  }
}
