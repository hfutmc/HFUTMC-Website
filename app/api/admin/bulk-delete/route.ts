import type { NextRequest } from "next/server";
import { AuthError, requireAdmin, requireSuperAdmin } from "@/lib/api-auth";
import { getDb } from "@/lib/db";
import { err, ok } from "@/lib/response";

const resources = {
  events: "events",
  servers: "servers",
  prizes: "prize_inventory",
  comments: "event_comments",
  members: "users",
  gallery: "gallery_photos",
} as const;

export async function POST(request: NextRequest) {
  try {
    const actor = requireAdmin(request);
    const body = await request.json().catch(() => null);
    const resource = body?.resource as keyof typeof resources;
    const ids: unknown = body?.ids;
    if (!Object.hasOwn(resources, resource) || !Array.isArray(ids) || !ids.length || ids.length > 100 ||
        ids.some(id => !Number.isSafeInteger(id) || id < 1)) return err("请选择 1 至 100 条有效记录");
    if (resource === "prizes" || resource === "members") requireSuperAdmin(request);
    if (resource === "members" && ids.includes(actor.user_id)) return err("不能删除当前账号");
    const selected = [...new Set<number>(ids)];
    const db = await getDb();
    const table = resources[resource];
    const slots = selected.map(() => "?").join(",");
    db.exec("BEGIN IMMEDIATE");
    try {
      const filter = resource === "gallery" ? "" :
        resource === "members" ? " AND deleted_at IS NULL AND role = 'user'" : " AND deleted_at IS NULL";
      const found = db.prepare(`SELECT count(*) AS count FROM ${table} WHERE id IN (${slots})${filter}`).get(...selected);
      if (Number(found?.count) !== selected.length) {
        db.exec("ROLLBACK");
        return err("选中项包含已删除或无权操作的记录，请刷新后重试", 409);
      }
      if (resource === "gallery") {
        db.prepare(`DELETE FROM gallery_photos WHERE id IN (${slots})`).run(...selected);
      } else {
        db.prepare(`UPDATE ${table} SET deleted_at = CURRENT_TIMESTAMP WHERE id IN (${slots})`).run(...selected);
        if (resource === "members") {
          db.prepare(`UPDATE users SET updated_at = CURRENT_TIMESTAMP WHERE id IN (${slots})`).run(...selected);
          db.prepare(`UPDATE profiles SET updated_at = CURRENT_TIMESTAMP WHERE user_id IN (${slots})`).run(...selected);
        }
      }
      db.exec("COMMIT");
      return ok({ deleted: selected.length });
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } catch (error) {
    if (error instanceof AuthError) return err(error.message, error.status);
    return err("批量删除失败，请刷新后重试", 500);
  }
}
