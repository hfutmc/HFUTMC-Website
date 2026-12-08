import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// GET /api/submissions/[id] — 查看单条投稿详情
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const item = queryOne(
      db, "SELECT * FROM activity_submissions WHERE id = ? AND deleted_at IS NULL", [id],
    );
    if (!item) return err("投稿不存在", 404);

    return ok(item);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "获取投稿详情失败", 500);
  }
}

// PUT /api/submissions/[id] — 管理员审核投稿
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const existing = queryOne(
      db, "SELECT * FROM activity_submissions WHERE id = ? AND deleted_at IS NULL", [id],
    );
    if (!existing) return err("投稿不存在", 404);

    const data = sanitizeStrings(await body(req), ["review_remark"], 500);

    const status = data.status;
    if (!["approved", "rejected"].includes(status)) {
      return err("审核状态只能为 approved 或 rejected");
    }

    execute(
      db,
      `UPDATE activity_submissions
       SET status = ?, reviewer_id = ?, review_remark = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [status, admin.user_id, data.review_remark || "", id],
    );
    saveDbSync();

    const updated = queryOne(db, "SELECT * FROM activity_submissions WHERE id = ?", [id]);
    return ok(updated);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "审核投稿失败", 500);
  }
}
