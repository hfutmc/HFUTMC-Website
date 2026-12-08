import { NextRequest } from "next/server";
import { getDb, queryAll } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();

    const rows = queryAll(
      db,
      `SELECT
        pc.id, pc.user_id, pc.event_id, pc.prize_id, pc.claimed_code, pc.claimed_at,
        pi.id as pi_id, pi.name as pi_name, pi.type as pi_type, pi.category as pi_category,
        e.id as e_id, e.title as e_title
       FROM prize_claims pc
       JOIN prize_inventory pi ON pc.prize_id = pi.id
       LEFT JOIN events e ON pc.event_id = e.id
       WHERE pc.user_id = ? AND pc.deleted_at IS NULL
       ORDER BY pc.claimed_at DESC`,
      [user.user_id]
    );

    const items = rows.map((row: any) => ({
      id: row.id,
      user_id: row.user_id,
      event_id: row.event_id,
      prize_id: row.prize_id,
      claimed_code: row.claimed_code,
      claimed_at: row.claimed_at,
      prize: {
        id: row.pi_id,
        name: row.pi_name,
        type: row.pi_type,
        category: row.pi_category,
      },
      event: row.e_id
        ? { id: row.e_id, title: row.e_title }
        : null,
    }));

    return ok({ items });
  } catch (e: any) {
    return err(e.message || "获取领取记录失败");
  }
}
