import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

// POST /api/comments/[id]/like — 点赞/取消点赞评论
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const { id } = await params;
    const commentId = parseInt(id);

    const comment = queryOne(db, "SELECT id, likes FROM event_comments WHERE id = ? AND deleted_at IS NULL", [commentId]);
    if (!comment) return err("评论不存在", 404);

    // 检查是否已点赞
    const existing = queryOne(db, "SELECT id FROM comment_likes WHERE comment_id = ? AND user_id = ?", [commentId, user.user_id]);

    if (existing) {
      // 取消点赞
      execute(db, "DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?", [commentId, user.user_id]);
      execute(db, "UPDATE event_comments SET likes = MAX(0, likes - 1) WHERE id = ?", [commentId]);
      saveDbSync();
      return ok({ liked: false, likes: Math.max(0, (comment.likes as number) - 1) });
    } else {
      // 点赞
      execute(db, "INSERT INTO comment_likes (comment_id, user_id) VALUES (?, ?)", [commentId, user.user_id]);
      execute(db, "UPDATE event_comments SET likes = likes + 1 WHERE id = ?", [commentId]);
      saveDbSync();
      return ok({ liked: true, likes: (comment.likes as number) + 1 });
    }
  } catch (e: any) {
    return err(e.message || "操作失败", 500);
  }
}
