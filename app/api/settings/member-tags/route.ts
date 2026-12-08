/**
 * 成员标签管理 API（支持标签颜色）
 *
 * GET    /api/settings/member-tags      公开：全部可用标签 + 颜色 { tags, colors }
 * POST   /api/settings/member-tags      管理员：新增标签 { tag, color? }
 * PUT    /api/settings/member-tags      管理员：修改标签颜色 { tag, color }
 * DELETE /api/settings/member-tags      管理员：删除标签 ?tag=xxx
 */

import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin } from "@/lib/api-auth";
import { ALL_TAGS } from "@/types";

const STORE_KEY = "member_tags";
const COLOR_KEY = "member_tag_colors";
const MAX_TAGS = 50;
const MAX_LEN = 12;

// 标签 → 默认颜色（内置标签的默认配色，新标签默认石头灰）
const DEFAULT_TAG_COLORS: Record<string, string> = {
  运营成员: "var(--mc-green-dark)",
  技术组: "var(--mc-blue)",
  宣传组: "var(--mc-red)",
  外联组: "var(--mc-dirt)",
  社区管理员: "var(--mc-gold)",
  复原工程参与者: "var(--mc-cyan)",
  整合包开发者: "var(--mc-cyan)",
  小游戏主持者: "var(--mc-blue)",
  外校友人: "#8e44ad",
  网站管理员: "var(--mc-gold)",
};

// 读取已配置的标签（未配置时返回内置默认标签）
function loadTags(db: any): string[] {
  const row = queryOne(db, "SELECT value FROM settings WHERE key = ?", [STORE_KEY]);
  if (!row?.value) return [...ALL_TAGS] as string[];
  try {
    const arr = JSON.parse(row.value);
    if (Array.isArray(arr)) return arr.filter((t) => typeof t === "string");
  } catch {}
  return [...ALL_TAGS] as string[];
}

function saveTags(db: any, tags: string[]) {
  execute(
    db,
    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
    [STORE_KEY, JSON.stringify(tags)],
  );
  saveDbSync();
}

// 读取标签颜色表（{ 标签名: 颜色 }，缺失的用默认色）
function loadColors(db: any, tags: string[]): Record<string, string> {
  const row = queryOne(db, "SELECT value FROM settings WHERE key = ?", [COLOR_KEY]);
  let saved: Record<string, string> = {};
  if (row?.value) {
    try {
      const obj = JSON.parse(row.value);
      if (obj && typeof obj === "object") saved = obj;
    } catch {}
  }
  const colors: Record<string, string> = {};
  for (const t of tags) {
    colors[t] = saved[t] || DEFAULT_TAG_COLORS[t] || "var(--mc-stone)";
  }
  return colors;
}

function saveColors(db: any, colors: Record<string, string>) {
  execute(
    db,
    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
    [COLOR_KEY, JSON.stringify(colors)],
  );
  saveDbSync();
}

// GET — 公开：获取全部标签 + 颜色
export async function GET() {
  try {
    const db = await getDb();
    const tags = loadTags(db);
    return ok({ tags, colors: loadColors(db, tags) });
  } catch (e: any) {
    return err(e.message || "获取标签失败", 500);
  }
}

// POST — 管理员：新增标签（可带颜色）
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);
    let b: any = {};
    try { b = await req.json(); } catch {}
    const tag = (b.tag || "").trim();
    const color = (b.color || "").trim();
    if (!tag) return err("标签不能为空");
    if (tag.length > MAX_LEN) return err(`标签长度不能超过 ${MAX_LEN} 字`);

    const db = await getDb();
    const tags = loadTags(db);
    if (tags.includes(tag)) return err("该标签已存在");
    if (tags.length >= MAX_TAGS) return err(`最多支持 ${MAX_TAGS} 个标签`);

    const next = [...tags, tag];
    saveTags(db, next);
    // 带颜色则一并保存
    if (color) {
      const colors = loadColors(db, next);
      colors[tag] = color;
      saveColors(db, colors);
    }
    return ok({ tags: loadTags(db), colors: loadColors(db, next) });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "新增标签失败", 500);
  }
}

// PUT — 管理员：修改标签颜色
export async function PUT(req: NextRequest) {
  try {
    requireAdmin(req);
    let b: any = {};
    try { b = await req.json(); } catch {}
    const tag = (b.tag || "").trim();
    const color = (b.color || "").trim();
    if (!tag) return err("缺少标签名");
    if (!color) return err("缺少颜色");

    const db = await getDb();
    const tags = loadTags(db);
    if (!tags.includes(tag)) return err("标签不存在");
    const colors = loadColors(db, tags);
    colors[tag] = color;
    saveColors(db, colors);
    return ok({ tags, colors });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "修改颜色失败", 500);
  }
}

// DELETE — 管理员：删除标签（同步清理颜色）
export async function DELETE(req: NextRequest) {
  try {
    requireAdmin(req);
    const tag = (req.nextUrl.searchParams.get("tag") || "").trim();
    if (!tag) return err("缺少标签名");

    const db = await getDb();
    const tags = loadTags(db);
    if (!tags.includes(tag)) return err("标签不存在");
    const next = tags.filter((t) => t !== tag);
    saveTags(db, next);
    // 同步删除颜色
    const colors = loadColors(db, tags);
    delete colors[tag];
    saveColors(db, colors);
    return ok({ tags: loadTags(db), colors: loadColors(db, next) });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "删除标签失败", 500);
  }
}
