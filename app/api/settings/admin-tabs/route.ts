/**
 * 后台标签页顺序管理 API（按管理员个人绑定）
 *
 * GET  /api/settings/admin-tabs      管理员：读取本人顺序（未配置时返回默认顺序）
 * PUT  /api/settings/admin-tabs      管理员：保存本人顺序 { order: string[] }
 */

import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin } from "@/lib/api-auth";

const STORE_KEY = "admin_tab_order";

// 与 admin/page.tsx 保持一致的默认顺序
const DEFAULT_ORDER = [
  "events", "servers", "prizes", "submissions", "moderation", "logs",
  "ai-tuning", "uploads", "gallery", "member-tags", "members", "settings", "site-health",
];

// 每个管理员的顺序独立存储（key 带 user_id），互不影响
function storeKey(userId: number): string {
  return `${STORE_KEY}:${userId}`;
}

function loadOrder(db: any, userId: number): string[] {
  const row = queryOne(db, "SELECT value FROM settings WHERE key = ?", [storeKey(userId)]);
  if (!row?.value) return [...DEFAULT_ORDER];
  try {
    const arr = JSON.parse(row.value);
    if (Array.isArray(arr)) {
      // 只保留合法 tab，并补上缺失的
      const valid = arr.filter((k) => DEFAULT_ORDER.includes(k));
      for (const k of DEFAULT_ORDER) {
        if (!valid.includes(k)) valid.push(k);
      }
      return valid;
    }
  } catch {}
  return [...DEFAULT_ORDER];
}

// GET — 读取当前管理员的标签页顺序
export async function GET(req: NextRequest) {
  try {
    const user = requireAdmin(req);
    const db = await getDb();
    return ok({ order: loadOrder(db, user.user_id) });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "获取顺序失败", 500);
  }
}

// PUT — 保存当前管理员的标签页顺序
export async function PUT(req: NextRequest) {
  try {
    const user = requireAdmin(req);
    let b: any = {};
    try { b = await req.json(); } catch {}
    const order: string[] = Array.isArray(b.order) ? b.order.filter((k: any) => typeof k === "string") : [];
    if (order.length === 0) return err("顺序不能为空");

    // 校验：必须包含所有合法 tab（允许缺省时自动补齐）
    const valid = order.filter((k) => DEFAULT_ORDER.includes(k));
    for (const k of DEFAULT_ORDER) {
      if (!valid.includes(k)) valid.push(k);
    }

    const db = await getDb();
    execute(
      db,
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
      [storeKey(user.user_id), JSON.stringify(valid)],
    );
    saveDbSync();
    return ok({ order: valid });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "保存顺序失败", 500);
  }
}
