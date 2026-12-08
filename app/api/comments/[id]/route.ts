import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

// DELETE /api/comments/[id] — 删除评论（作者本人 或 管理员；软删除，仅从展示中隐藏）
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const { id } = await params;

    const comment = queryOne(db, "SELECT * FROM event_comments WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!comment) return err("评论不存在", 404);

    const isAdmin = user.role === "admin" || user.role === "super_admin";
    if (comment.user_id !== user.user_id && !isAdmin) {
      return err("只能删除自己的评论", 403);
    }

    execute(db, "UPDATE event_comments SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    saveDbSync();

    return ok({ message: "已删除" });
  } catch (e: any) {
    return err(e.message || "删除评论失败", 500);
  }
}
