import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { readServerChanges } from "@/lib/server-fields";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await getDb();
    const { id } = await params;
    const server = queryOne(db, "SELECT * FROM servers WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!server) return err("服务器不存在", 404);
    return ok(server, 200, { "Cache-Control": PUBLIC_CACHE });
  } catch (e: any) {
    return err(e.message || "获取服务器详情失败");
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const existing = queryOne(db, "SELECT * FROM servers WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing) return err("服务器不存在", 404);

    const parsed = readServerChanges(await body(req), false);
    if (parsed.error) return err(parsed.error);

    const fields: string[] = [];
    const values: any[] = [];

    for (const [field, value] of Object.entries(parsed.data)) {
      fields.push(`${field} = ?`);
      values.push(value);
    }

    if (fields.length === 0) return err("没有需要更新的字段");

    fields.push("updated_at = CURRENT_TIMESTAMP");
    values.push(id);

    execute(db, `UPDATE servers SET ${fields.join(", ")} WHERE id = ?`, values);

    saveDbSync();

    const updated = queryOne(db, "SELECT * FROM servers WHERE id = ?", [id]);
    return ok(updated);
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "更新服务器失败");
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const existing = queryOne(db, "SELECT * FROM servers WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing) return err("服务器不存在", 404);

    execute(db, "UPDATE servers SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    saveDbSync();

    return ok({ message: "删除成功" });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "删除服务器失败");
  }
}
