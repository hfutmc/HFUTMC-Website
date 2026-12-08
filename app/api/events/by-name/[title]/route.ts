import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, queryValue } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

/**
 * 按活动名查询活动详情（用于 /weekly-events/[活动名] 等动态路由）
 * 路由参数由 Next.js 在传入前完成一次 URL 解码，这里不能再解一次：
 * 重复解码会让标题里的 "%" 触发 URIError（接口 500），带 % 前缀的标题也会被解坏
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ title: string }> }
) {
  try {
    const db = await getDb();
    const { title } = await params;
    const decoded = title.trim();

    if (!decoded) return err("活动名不能为空", 400);

    const event = queryOne(
      db,
      `SELECT e.*, u.littleskin_id AS host_name
       FROM events e
       LEFT JOIN users u ON e.host_id = u.id
       WHERE e.title = ? AND e.deleted_at IS NULL`,
      [decoded]
    );

    if (!event) return err("活动不存在", 404);

    const regCount = queryValue<number>(
      db,
      "SELECT COUNT(*) as cnt FROM registrations WHERE event_id = ?",
      [event.id]
    ) || 0;

    let winners: number[] = [];
    try {
      winners = JSON.parse(event.winners || "[]");
    } catch {
      winners = [];
    }

    // 参与玩家：报名该活动的成员（优先 Minecraft 用户名，其次 LittleSkin 角色名）
    const players = queryAll(
      db,
      `SELECT COALESCE(NULLIF(p.minecraft_username, ''), u.littleskin_id) AS name
       FROM registrations r
       JOIN users u ON r.user_id = u.id AND u.deleted_at IS NULL
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE r.event_id = ?
       ORDER BY r.created_at ASC`,
      [event.id]
    ).map((r) => r.name);

    // 当前用户是否已报名（评论权限判断用）
    const currentUser = getAuthUser(_req);
    let current_registered = false;
    if (currentUser) {
      current_registered = !!queryOne(db, "SELECT id FROM registrations WHERE event_id = ? AND user_id = ?", [event.id, currentUser.user_id]);
    }

    return ok({
      event: {
        ...event,
        content: event.content || "",
        submitter: event.submitter || "",
        file_url: event.file_url || "",
        winners,
      },
      registration_count: regCount,
      winners,
      players,
      current_registered,
    });
  } catch (e: any) {
    return err(e.message || "获取活动详情失败", 500);
  }
}
