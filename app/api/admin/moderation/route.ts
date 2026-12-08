import { NextRequest } from "next/server";
import { getDb, queryAll } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";

// GET /api/admin/moderation — 获取待审核列表及统计
export async function GET(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();

    // 待审核投稿
    const pendingSubmissions = queryAll(
      db,
      `SELECT id, user_id, user_name, title, content, image_url, created_at
       FROM activity_submissions WHERE status = 'pending' AND deleted_at IS NULL
       ORDER BY created_at DESC`,
    );

    // 待审核评论
    const pendingComments = queryAll(
      db,
      `SELECT c.id, c.event_id, c.user_id, c.user_name, c.content, c.created_at,
              e.title AS event_title
       FROM event_comments c
       LEFT JOIN events e ON c.event_id = e.id
       WHERE c.status = 'pending' AND c.deleted_at IS NULL
       ORDER BY c.created_at DESC`,
    );

    // 已通过评论数（用于列表）
    const approvedComments = queryAll(
      db,
      `SELECT c.id, c.event_id, c.user_id, c.user_name, c.content, c.likes, c.created_at,
              e.title AS event_title
       FROM event_comments c
       LEFT JOIN events e ON c.event_id = e.id
       WHERE c.status = 'approved' AND c.deleted_at IS NULL
       ORDER BY c.created_at DESC LIMIT 50`,
    );

    return ok({
      pending_submissions: pendingSubmissions,
      pending_comments: pendingComments,
      approved_comments: approvedComments,
      pending_submission_count: pendingSubmissions.length,
      pending_comment_count: pendingComments.length,
      total_pending: pendingSubmissions.length + pendingComments.length,
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "获取审核列表失败", 500);
  }
}
