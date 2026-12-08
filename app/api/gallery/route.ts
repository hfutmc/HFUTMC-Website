/**
 * 合影轮播图 API
 *
 * GET    /api/gallery           公开：已启用的轮播图列表（带浏览器缓存头）
 * POST   /api/gallery           管理员：新增轮播图（image_url + caption）
 * PUT    /api/gallery           管理员：更新 caption / sort_order / enabled
 * DELETE /api/gallery?id=xxx    管理员：删除轮播图
 */

import { NextRequest } from "next/server";
import { getDb, queryAll, execute, lastId, saveDbSync } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { requireAdmin } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";

async function body(req: NextRequest) {
  try { return await req.json(); } catch { return {}; }
}

// GET — 公开列表（供首页背景轮播 + 放大镜预览使用）
export async function GET() {
  try {
    const db = await getDb();
    const items = queryAll(
      db,
      "SELECT id, image_url, caption, sort_order, is_pinned FROM gallery_photos WHERE enabled = 1 ORDER BY sort_order, id",
    );
    return ok({ items }, 200, { "Cache-Control": PUBLIC_CACHE });
  } catch (e: any) {
    return err(e.message || "获取合影列表失败", 500);
  }
}

// POST — 新增照片
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);
    const b = sanitizeStrings(await body(req), ["image_url", "caption"], 2000);
    const imageUrl = (b.image_url || "").trim();
    if (!imageUrl) return err("图片地址不能为空");

    const db = await getDb();
    const sort = Number(b.sort_order) || 0;
    execute(
      db,
      "INSERT INTO gallery_photos (image_url, caption, sort_order) VALUES (?, ?, ?)",
      [imageUrl, b.caption || "", sort],
    );
    saveDbSync();
    return ok({ id: lastId(db) });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "新增照片失败", 500);
  }
}

// PUT — 更新说明/排序/启用状态
export async function PUT(req: NextRequest) {
  try {
    requireAdmin(req);
    const b = sanitizeStrings(await body(req), ["caption"], 2000);
    const id = Number(b.id);
    if (!id) return err("缺少照片 ID");

    const db = await getDb();
    const fields: string[] = [];
    const values: any[] = [];

    if (b.caption !== undefined) {
      fields.push("caption = ?");
      values.push(b.caption);
    }
    if (b.sort_order !== undefined) {
      fields.push("sort_order = ?");
      values.push(Number(b.sort_order) || 0);
    }
    if (b.enabled !== undefined) {
      fields.push("enabled = ?");
      values.push(b.enabled ? 1 : 0);
    }
    if (b.is_pinned !== undefined) {
      // 固定背景：同一时刻只允许一张（固定 A 时自动取消其他照片的固定）
      const pin = b.is_pinned ? 1 : 0;
      execute(db, "UPDATE gallery_photos SET is_pinned = 0 WHERE id != ?", [id]);
      fields.push("is_pinned = ?");
      values.push(pin);
    }

    if (fields.length === 0) return err("没有可更新的字段");
    fields.push("updated_at = CURRENT_TIMESTAMP");
    values.push(id);
    execute(db, `UPDATE gallery_photos SET ${fields.join(", ")} WHERE id = ?`, values);
    saveDbSync();
    return ok({ id });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "更新照片失败", 500);
  }
}

// DELETE — 删除照片
export async function DELETE(req: NextRequest) {
  try {
    requireAdmin(req);
    const id = Number(req.nextUrl.searchParams.get("id"));
    if (!id) return err("缺少照片 ID");

    const db = await getDb();
    execute(db, "DELETE FROM gallery_photos WHERE id = ?", [id]);
    saveDbSync();
    return ok({ id });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "删除照片失败", 500);
  }
}
