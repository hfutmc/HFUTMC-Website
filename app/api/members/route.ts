import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, queryValue, execute, lastId, saveDbSync } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { requireAdmin } from "@/lib/api-auth";
import { hashPassword } from "@/lib/auth-utils";
import { sanitizeStrings } from "@/lib/sanitize";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

function parseTags(tags: string): string[] {
  try { return JSON.parse(tags) as string[]; } catch { return []; }
}

function buildMemberRow(row: Record<string, any>) {
  return {
    id: row.user_id,
    user_id: row.user_id,
    littleskin_id: row.littleskin_id,
    minecraft_username: row.minecraft_username,
    qq_number: row.qq_number,
    school: row.school,
    bio: row.bio,
    tags: parseTags(row.tags),
    avatar_url: row.avatar_url,
    role: row.role,
  };
}

// 一次性查聚合数据：勋章 / 佩戴 / 参与活动数（避免 N+1）
function attachMemberStats(db: any, items: any[]) {
  if (items.length === 0) return;
  const ids = items.map((m) => m.user_id);
  const placeholders = ids.map(() => "?").join(",");

  const medalRows = queryAll(
    db,
    `SELECT user_id, medal_key, label FROM user_medals WHERE user_id IN (${placeholders}) ORDER BY id`,
    ids,
  );
  const equipRows = queryAll(
    db,
    `SELECT user_id, equipped_medals FROM profiles WHERE user_id IN (${placeholders})`,
    ids,
  );
  const countRows = queryAll(
    db,
    `SELECT user_id, COUNT(*) AS c FROM registrations WHERE user_id IN (${placeholders}) GROUP BY user_id`,
    ids,
  );

  const medalsByUser = new Map<number, { key: string; label: string }[]>();
  for (const r of medalRows) {
    const arr = medalsByUser.get(r.user_id) || [];
    arr.push({ key: r.medal_key, label: r.label });
    medalsByUser.set(r.user_id, arr);
  }
  const equipByUser = new Map<number, string[]>();
  for (const r of equipRows) {
    try { equipByUser.set(r.user_id, JSON.parse(r.equipped_medals || "[]")); } catch { equipByUser.set(r.user_id, []); }
  }
  const countByUser = new Map<number, number>();
  for (const r of countRows) countByUser.set(r.user_id, r.c);

  for (const m of items) {
    const uid = m.user_id;
    m.medals = medalsByUser.get(uid) || [];
    m.equipped_medals = equipByUser.get(uid) || [];
    m.event_count = countByUser.get(uid) || 0;
  }
}

// GET /api/members — 成员列表
export async function GET(req: NextRequest) {
  try {
    const { searchParams: sp } = new URL(req.url);
    // 非数字参数会让 parseInt 得到 NaN，直接进 LIMIT/OFFSET 会整条 SQL 报错（500），这里回落到默认值
    const page = Math.max(1, parseInt(sp.get("page") || "1") || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(sp.get("page_size") || "20") || 20));
    const tag = sp.get("tag") || "";
    const keyword = sp.get("keyword") || "";

    const db = await getDb();

    // 构建 WHERE 条件
    const conditions: string[] = ["u.deleted_at IS NULL"];
    const params: any[] = [];

    if (tag) {
      conditions.push("p.tags LIKE ?");
      params.push(`%"${tag}"%`);
    }
    if (keyword) {
      conditions.push("(u.littleskin_id LIKE ? OR p.minecraft_username LIKE ? OR p.qq_number LIKE ?)");
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // 查总数
    const total = queryValue<number>(
      db,
      `SELECT COUNT(*) FROM profiles p LEFT JOIN users u ON p.user_id = u.id ${where}`,
      params
    ) ?? 0;

    // 查分页数据
    const offset = (page - 1) * pageSize;
    const rows = queryAll(
      db,
      `SELECT u.id AS user_id, u.littleskin_id, u.role,
              p.minecraft_username, p.qq_number, p.school, p.bio, p.tags, p.avatar_url
       FROM profiles p
       LEFT JOIN users u ON p.user_id = u.id
       ${where}
       ORDER BY u.id ASC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    const items = rows.map(buildMemberRow);
    attachMemberStats(db, items);

    return ok({ items, total, page, page_size: pageSize }, 200, {
      "Cache-Control": PUBLIC_CACHE,
    });
  } catch (e: any) {
    return err(e.message || "获取成员列表失败", 500);
  }
}

// POST /api/members — 创建成员（管理员）
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);
    const b = sanitizeStrings(await body(req), [
      "littleskin_id", "minecraft_username", "qq_number", "school", "bio",
    ], 2000);

    const littleskin_id: string = b.littleskin_id || "";
    const password: string = b.password || "";
    const minecraft_username: string = b.minecraft_username || "";
    const qq_number: string = b.qq_number || "";
    const school: string = b.school || "";
    const bio: string = b.bio || "";
    const tags: string[] = Array.isArray(b.tags) ? b.tags : [];
    const role: string = b.role || "user";

    if (!littleskin_id) return err("littleskin_id 不能为空");
    if (!password) return err("密码不能为空");

    const db = await getDb();

    // 检查是否已存在
    const existing = queryOne(db, "SELECT id FROM users WHERE littleskin_id = ? AND deleted_at IS NULL", [littleskin_id]);
    if (existing) return err("该 LittleSkin 角色名已存在", 409);

    // 创建用户
    const pwHash = hashPassword(password);
    execute(db, "INSERT INTO users (littleskin_id, password_hash, role) VALUES (?, ?, ?)", [littleskin_id, pwHash, role]);
    const userId = lastId(db);

    // 创建 profile
    const tagsJson = JSON.stringify(tags);
    execute(
      db,
      "INSERT INTO profiles (user_id, minecraft_username, qq_number, school, bio, tags) VALUES (?, ?, ?, ?, ?, ?)",
      [userId, minecraft_username, qq_number, school, bio, tagsJson]
    );

    saveDbSync();

    const member = {
      id: userId,
      user_id: userId,
      littleskin_id,
      minecraft_username,
      qq_number,
      school,
      bio,
      tags,
      avatar_url: "",
      role,
    };

    return ok(member, 201);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "创建成员失败", 500);
  }
}
