/**
 * 冰糖 AI 上下文管理（仅管理员）
 *
 * GET    /api/admin/ai-context    → 获取当前自定义上下文
 * PUT    /api/admin/ai-context    → 设置自定义上下文 { context_text: string }
 * DELETE /api/admin/ai-context    → 清除自定义上下文，恢复默认
 */

import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { sanitizeText } from "@/lib/sanitize";

export async function GET(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const row = queryOne(
      db,
      "SELECT context_text, updated_at FROM ai_context WHERE id = 1",
    );
    return ok({ context_text: row?.context_text || "", updated_at: row?.updated_at || null });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "获取上下文失败", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();

    const body = await req.json().catch(() => ({}));
    const text = sanitizeText(body.context_text, 5000);

    // upsert 单例
    execute(db,
      `INSERT INTO ai_context (id, context_text, updated_at) VALUES (1, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(id) DO UPDATE SET context_text = excluded.context_text, updated_at = CURRENT_TIMESTAMP`,
      [text],
    );
    saveDbSync();

    const row = queryOne(
      db,
      "SELECT context_text, updated_at FROM ai_context WHERE id = 1",
    );

    return ok({
      message: text ? "上下文已保存" : "上下文已清除",
      context_text: row?.context_text || "",
      updated_at: row?.updated_at || null,
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "保存上下文失败", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();

    execute(db, "DELETE FROM ai_context WHERE id = 1");
    saveDbSync();

    return ok({ message: "上下文已清除，AI 恢复默认行为" });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "清除上下文失败", 500);
  }
}
