import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// PUT /api/admin/moderation/comments/[id] — 审核评论（通过/驳回）
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const { action, remark } = await body(req);
    if (!action || !["approved", "rejected"].includes(action)) {
      return err("请指定审核动作: approved 或 rejected");
    }

    const comment = queryOne(db, "SELECT * FROM event_comments WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!comment) return err("评论不存在", 404);

    if (action === "approved") {
      execute(db, "UPDATE event_comments SET status = 'approved' WHERE id = ?", [id]);
    } else {
      execute(db, "UPDATE event_comments SET status = 'rejected' WHERE id = ?", [id]);
    }
    saveDbSync();

    return ok({ message: action === "approved" ? "评论已通过" : "评论已驳回", id: parseInt(id) });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "审核失败", 500);
  }
}

// DELETE /api/admin/moderation/comments/[id] — 删除评论
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    execute(db, "UPDATE event_comments SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    saveDbSync();

    return ok({ message: "评论已删除" });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "删除失败", 500);
  }
}
