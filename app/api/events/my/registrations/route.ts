import { NextRequest } from "next/server";
import { getDb, queryAll } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();

    const registrations = queryAll(
      db,
      `SELECT r.id, r.event_id, r.user_id, r.littleskin_id, r.school, r.signed_at,
              e.id AS event_id_dup, e.title AS event_title, e.type AS event_type, e.status AS event_status
       FROM registrations r
       JOIN events e ON r.event_id = e.id AND e.deleted_at IS NULL
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC`,
      [user.user_id]
    );

    const items = registrations.map((r: any) => ({
      id: r.id,
      event_id: r.event_id,
      user_id: r.user_id,
      littleskin_id: r.littleskin_id,
      school: r.school,
      signed_at: r.signed_at,
      event: {
        id: r.event_id,
        title: r.event_title,
        type: r.event_type,
        status: r.event_status,
      },
    }));

    return ok({ items });
  } catch (e: any) {
    return err(e.message || "获取报名列表失败", 500);
  }
}
