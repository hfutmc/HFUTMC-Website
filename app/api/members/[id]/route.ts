import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, queryValue, execute, saveDbSync } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { getAuthUser, requireAdmin } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";
import { hasSensitive } from "@/lib/sensitive";
import { completeOnboardingStep } from "@/lib/onboarding";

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

// GET /api/members/[id] — 成员详情
// 参数支持三种格式，方便站内外通过链接直接访问：
//   1. 数字 ID：/api/members/5
//   2. LittleSkin 角色名：/api/members/MendelPeas
//   3. 原版 ID（Minecraft 用户名）：/api/members/Steve
// 名字查询均大小写不敏感（COLLATE NOCASE）
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const key = id.trim();
    if (!key) return err("无效的成员标识", 400);

    const db = await getDb();

    // 纯数字 → 按用户 ID 查；否则按 LittleSkin 角色名 / 原版 ID 查（大小写不敏感）
    const isNumericId = /^\d+$/.test(key);
    const row = isNumericId
      ? queryOne(
          db,
          `SELECT u.id AS user_id, u.littleskin_id, u.role,
                  p.minecraft_username, p.qq_number, p.school, p.bio, p.tags, p.avatar_url, p.equipped_medals
           FROM profiles p
           LEFT JOIN users u ON p.user_id = u.id
           WHERE u.id = ? AND u.deleted_at IS NULL`,
          [parseInt(key)]
        )
      : queryOne(
          db,
          `SELECT u.id AS user_id, u.littleskin_id, u.role,
                  p.minecraft_username, p.qq_number, p.school, p.bio, p.tags, p.avatar_url, p.equipped_medals
           FROM profiles p
           LEFT JOIN users u ON p.user_id = u.id
           WHERE (u.littleskin_id = ? COLLATE NOCASE OR p.minecraft_username = ? COLLATE NOCASE)
             AND u.deleted_at IS NULL`,
          [key, key]
        );

    if (!row) return err("成员不存在", 404);

    const member = await loadMemberDetail(db, row);

    return ok(member, 200, { "Cache-Control": PUBLIC_CACHE });
  } catch (e: any) {
    return err(e.message || "获取成员详情失败", 500);
  }
}

// 组装勋章 / 佩戴 / 参与活动数 / 活动记录
async function loadMemberDetail(db: any, row: Record<string, any>) {
  const member: any = buildMemberRow(row);
  member.medals = queryAll(
    db,
    "SELECT medal_key AS key, label FROM user_medals WHERE user_id = ? ORDER BY id",
    [member.user_id],
  );
  try { member.equipped_medals = JSON.parse(row.equipped_medals || "[]"); } catch { member.equipped_medals = []; }
  member.event_count = queryValue<number>(
    db,
    "SELECT COUNT(*) FROM registrations WHERE user_id = ?",
    [member.user_id],
  ) ?? 0;
  member.activity_events = queryAll(
      db,
      `SELECT e.id AS event_id, e.title AS name, e.type, r.signed_at
       FROM registrations r
       JOIN events e ON r.event_id = e.id
       WHERE r.user_id = ? AND e.deleted_at IS NULL
       ORDER BY e.start_time DESC, e.id DESC`,
      [member.user_id],
    );
  return member;
}

// PUT /api/members/[id] — 更新成员信息
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const { id } = await params;
    const targetKey = id.trim();
    const db = await getDb();
    const targetUserId = /^\d+$/.test(targetKey)
      ? Number(targetKey)
      : Number(queryValue(
          db,
          `SELECT u.id
           FROM users u
           LEFT JOIN profiles p ON p.user_id = u.id
           WHERE (u.littleskin_id = ? COLLATE NOCASE OR p.minecraft_username = ? COLLATE NOCASE)
             AND u.deleted_at IS NULL`,
          [targetKey, targetKey],
        ));
    if (!targetUserId) return err("无效的成员标识");

    // 只能编辑自己，或者管理员可以编辑任何人
    if (user.user_id !== targetUserId) {
      const adminRoles = ["admin", "super_admin", "web_dev"];
      if (!adminRoles.includes(user.role)) return err("权限不足", 403);
    }

    const b = sanitizeStrings(await body(req), [
      "minecraft_username", "qq_number", "school", "bio", "littleskin_id",
    ], 2000);

    // littleskin_id 更新（users 表，需校验唯一性）
    if (b.littleskin_id !== undefined) {
      const trimmedId = b.littleskin_id.trim();
      if (!trimmedId) return err("LittleSkin 角色名不能为空");
      // 检查是否与其他用户重复
      const existing = queryValue(
        db,
        "SELECT id FROM users WHERE littleskin_id = ? AND id != ? AND deleted_at IS NULL",
        [trimmedId, targetUserId],
      );
      if (existing) return err("该 LittleSkin 角色名已被其他用户使用");
      execute(db, "UPDATE users SET littleskin_id = ? WHERE id = ?", [trimmedId, targetUserId]);
    }

    // 构建动态 UPDATE（profiles 表）
    const fields: string[] = [];
    const values: any[] = [];

    if (b.minecraft_username !== undefined) {
      fields.push("minecraft_username = ?");
      values.push(b.minecraft_username);
    }
    if (b.qq_number !== undefined) {
      fields.push("qq_number = ?");
      values.push(b.qq_number);
    }
    if (b.school !== undefined) {
      fields.push("school = ?");
      values.push(b.school);
    }
    if (b.bio !== undefined) {
      // 自我介绍属于 UGC，命中敏感词直接拒绝
      if (hasSensitive(b.bio)) return err("自我介绍包含违规词汇，请修改后重试", 400);
      fields.push("bio = ?");
      values.push(b.bio);
    }
    if (b.tags !== undefined) {
      fields.push("tags = ?");
      values.push(JSON.stringify(b.tags));
    }
    if (b.avatar_url !== undefined) {
      fields.push("avatar_url = ?");
      values.push(b.avatar_url);
    }
    if (b.equipped_medals !== undefined) {
      // 佩戴勋章：最多 5 个，且只能佩戴自己已获得的勋章
      const equipped: string[] = Array.isArray(b.equipped_medals)
        ? b.equipped_medals.filter((k: any) => typeof k === "string").slice(0, 5)
        : [];
      if (equipped.length > 0) {
        const owned = new Set(
          (queryAll(db, "SELECT medal_key FROM user_medals WHERE user_id = ?", [targetUserId]) || []).map((r) => r.medal_key)
        );
        const valid = equipped.filter((k) => owned.has(k));
        fields.push("equipped_medals = ?");
        values.push(JSON.stringify(valid));
      } else {
        fields.push("equipped_medals = ?");
        values.push("[]");
      }
    }

    if (fields.length > 0) {
      fields.push("updated_at = CURRENT_TIMESTAMP");
      values.push(targetUserId);
      execute(db, `UPDATE profiles SET ${fields.join(", ")} WHERE user_id = ?`, values);
    }
    saveDbSync();

    // 返回更新后的成员
    const row = queryOne(
      db,
      `SELECT u.id AS user_id, u.littleskin_id, u.role,
              p.minecraft_username, p.qq_number, p.school, p.bio, p.tags, p.avatar_url, p.equipped_medals
       FROM profiles p
       LEFT JOIN users u ON p.user_id = u.id
       WHERE u.id = ? AND u.deleted_at IS NULL`,
      [targetUserId]
    );

    if (!row) return err("成员不存在", 404);

    const selectedTags = parseTags(row.tags || "[]");
    if (
      String(row.minecraft_username || "").trim()
      && String(row.qq_number || "").trim()
      && selectedTags.length > 0
    ) {
      completeOnboardingStep(db, targetUserId, "profile");
    }

    const member = await loadMemberDetail(db, row);
    return ok(member);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "更新成员失败", 500);
  }
}

// DELETE /api/members/[id] — 删除成员（软删除）
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);

    const { id } = await params;
    const userId = parseInt(id);
    if (isNaN(userId)) return err("无效的成员 ID");

    const db = await getDb();

    const now = new Date().toISOString();
    execute(db, "UPDATE profiles SET updated_at = ? WHERE user_id = ?", [now, userId]);
    execute(db, "UPDATE users SET deleted_at = ?, updated_at = ? WHERE id = ?", [now, now, userId]);
    saveDbSync();

    return ok({ message: "已删除" });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "删除成员失败", 500);
  }
}
