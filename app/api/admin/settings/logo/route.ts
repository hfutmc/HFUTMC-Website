import { NextRequest } from "next/server";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { getDb } from "@/lib/db";
import { ok, err } from "@/lib/response";

// PUT /api/admin/settings/logo — 管理员设置社区 logo（body: { logo_url: string }，传空串恢复默认）
export async function PUT(req: NextRequest) {
  try {
    requireAdmin(req);
    const body = await req.json();
    const value = String(body.logo_url || "").trim();
    const db = await getDb();
    db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('logo_url', ?, CURRENT_TIMESTAMP)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
    ).run(value);
    return ok({ logo_url: value });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "保存失败", 500);
  }
}
