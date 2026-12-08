import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireSuperAdmin, AuthError } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = requireSuperAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const existing = queryOne(db, "SELECT * FROM prize_inventory WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing) return err("奖品不存在", 404);

    const b = sanitizeStrings(await body(req), [
      "name", "sponsor", "image_url", "cdk_codes",
    ], 2000);

    const fields: string[] = [];
    const values: any[] = [];

    const allowedFields = ["name", "type", "category", "total_quantity", "remaining_quantity", "image_url", "sponsor", "cdk_codes"];
    for (const field of allowedFields) {
      if (b[field] !== undefined) {
        fields.push(`${field} = ?`);
        values.push(b[field]);
      }
    }

    if (fields.length === 0) return err("没有需要更新的字段");

    fields.push("updated_at = CURRENT_TIMESTAMP");
    values.push(id);

    execute(db, `UPDATE prize_inventory SET ${fields.join(", ")} WHERE id = ?`, values);

    saveDbSync();

    const updated = queryOne(db, "SELECT * FROM prize_inventory WHERE id = ?", [id]);
    return ok(updated);
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "更新奖品失败");
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = requireSuperAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const existing = queryOne(db, "SELECT * FROM prize_inventory WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing) return err("奖品不存在", 404);

    execute(db, "UPDATE prize_inventory SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    saveDbSync();

    return ok({ message: "删除成功" });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "删除奖品失败");
  }
}
