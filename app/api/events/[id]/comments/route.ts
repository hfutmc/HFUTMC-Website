import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, queryValue, execute, lastId, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";
import { hasSensitive } from "@/lib/sensitive";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// GET /api/events/[id]/comments — 获取活动评论（普通用户只看已通过，管理员看全部）
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = getAuthUser(req);
    const isAdmin = user?.role === "admin" || user?.role === "super_admin";
    const db = await getDb();
    const { id } = await params;

    const event = queryOne(db, "SELECT id FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!event) return err("活动不存在", 404);

    // 普通用户只能看到已通过的评论；管理员看到所有
    const statusFilter = isAdmin ? "" : "AND c.status = 'approved'";

    const total = queryValue<number>(
      db,
      `SELECT COUNT(*) FROM event_comments c WHERE c.event_id = ? AND c.deleted_at IS NULL ${statusFilter}`,
      [id],
    ) || 0;

    // 顶层评论（parent_id = 0）
    const topComments = queryAll(
      db,
      `SELECT c.id, c.event_id, c.user_id, c.user_name, c.content, c.parent_id, c.status, c.likes, c.created_at
       FROM event_comments c
       WHERE c.event_id = ? AND c.parent_id = 0 AND c.deleted_at IS NULL ${statusFilter}
       ORDER BY c.created_at DESC`,
      [id],
    );

    // 回复（parent_id != 0），按被回复的顶层评论分组
    const replyRows = queryAll(
      db,
      `SELECT c.id, c.event_id, c.user_id, c.user_name, c.content, c.parent_id, c.status, c.likes, c.created_at
       FROM event_comments c
       WHERE c.event_id = ? AND c.parent_id != 0 AND c.deleted_at IS NULL ${statusFilter}
       ORDER BY c.created_at ASC`,
      [id],
    );

    // 获取当前用户点赞了哪些评论
    let likedIds = new Set<number>();
    if (user) {
      const myLikes = queryAll(
        db,
        "SELECT comment_id FROM comment_likes WHERE user_id = ? AND comment_id IN (SELECT id FROM event_comments WHERE event_id = ?)",
        [user.user_id, id],
      );
      likedIds = new Set((myLikes as Array<{ comment_id: number }>).map(r => r.comment_id));
    }

    const decorate = (c: Record<string, unknown>) => ({ ...c, liked: likedIds.has(c.id as number) });
    const repliesByParent: Record<number, Array<Record<string, unknown>>> = {};
    for (const r of replyRows) {
      const pid = (r.parent_id as number) || 0;
      (repliesByParent[pid] = repliesByParent[pid] || []).push(decorate(r));
    }

    const items = (topComments as Array<Record<string, unknown>>).map((c) => ({
      ...decorate(c),
      replies: repliesByParent[c.id as number] || [],
    }));

    return ok({ items, total });
  } catch (e: any) {
    return err(e.message || "获取评论失败", 500);
  }
}

// POST /api/events/[id]/comments — 发表评论（需登录，新评论待审核）
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const { id } = await params;

    const event = queryOne(db, "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!event) return err("活动不存在", 404);

    const data = sanitizeStrings(await body(req), ["content", "parent_id"], 500);
    if (!data.content?.trim()) return err("评论内容不能为空");

    // 敏感词拦截：命中直接拒绝入库（不替换存储，防止违规内容留在数据库）
    if (hasSensitive(data.content)) return err("评论内容包含违规词汇，请修改后重试", 400);

    // 管理员评论自动通过，普通用户待审核
    const isAdmin = user.role === "admin" || user.role === "super_admin";

    // 只有报名该活动的玩家才能评论（管理员豁免）
    if (!isAdmin) {
      const reg = queryOne(db, "SELECT id FROM registrations WHERE event_id = ? AND user_id = ?", [id, user.user_id]);
      if (!reg) return err("只有报名该活动的玩家才能评论", 403);
    }

    // 回复：校验被回复的评论存在（只允许回复顶层评论，parent_id 为 0 表示顶层）
    const parentId = parseInt(data.parent_id) || 0;
    if (parentId > 0) {
      const parent = queryOne(db, "SELECT id FROM event_comments WHERE id = ? AND event_id = ? AND parent_id = 0 AND deleted_at IS NULL", [parentId, id]);
      if (!parent) return err("要回复的评论不存在");
    }

    const status = isAdmin ? "approved" : "pending";

    execute(
      db,
      "INSERT INTO event_comments (event_id, user_id, user_name, content, parent_id, status) VALUES (?, ?, ?, ?, ?, ?)",
      [id, user.user_id, user.littleskin_id, data.content.trim(), parentId, status],
    );

    const commentId = lastId(db);
    saveDbSync();

    // 首次评论奖励 10 粒积分（该用户全部评论数正好为 1 时到账一次）
    const commentTotal =
      queryValue<number>(
        db,
        "SELECT COUNT(*) FROM event_comments WHERE user_id = ? AND deleted_at IS NULL",
        [user.user_id],
      ) || 0;
    if (commentTotal === 1) {
      execute(db, "UPDATE profiles SET points = points + 10 WHERE user_id = ?", [user.user_id]);
      execute(
        db,
        "INSERT INTO points_log (user_id, points, type, reason) VALUES (?, 10, 'earn', '首次评论奖励')",
        [user.user_id],
      );
    }

    const comment = queryOne(db, "SELECT id, event_id, user_id, user_name, content, parent_id, status, likes, created_at FROM event_comments WHERE id = ?", [commentId]);
    return ok({ ...comment, message: isAdmin ? "评论已发表" : "评论已提交，待审核后显示" }, 201);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "发表评论失败", 500);
  }
}
