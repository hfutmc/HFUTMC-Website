import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";

async function body(req: NextRequest) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/** 校验玩家名：去空白、非空、限长（Minecraft ID 通常为英数下划线，这里宽松允许中文，防注入由参数化查询兜底） */
function cleanName(raw: unknown): string {
  const name = String(raw ?? "").trim();
  if (!name) return "";
  if (name.length > 32) return "";
  return name;
}

// GET /api/events/[id]/players — 管理员查看该活动全部报名记录（含游客/手动添加）
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const rows = queryAll(
      db,
      `SELECT r.id AS registration_id, r.user_id, r.school, r.created_at,
              COALESCE(NULLIF(p.minecraft_username, ''), u.littleskin_id, NULLIF(r.littleskin_id, '')) AS name
       FROM registrations r
       LEFT JOIN users u ON r.user_id = u.id AND u.deleted_at IS NULL
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE r.event_id = ?
       ORDER BY r.created_at ASC`,
      [id]
    );

    return ok({
      players: rows.map((r) => ({
        registration_id: r.registration_id,
        name: r.name || r.littleskin_id || "",
        user_id: r.user_id,
        school: r.school || "",
        created_at: r.created_at,
        is_user: Number(r.user_id) > 0,
      })),
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "获取报名玩家失败", 500);
  }
}

// POST /api/events/[id]/players — 管理员手动添加报名玩家（支持批量）
// body: { names: string[] } 或 { name: string }
// 已注册用户按 littleskin_id / minecraft_username 匹配 → 关联真实 user_id；否则记为游客(user_id=0)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const event = queryOne(db, "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!event) return err("活动不存在", 404);

    const data = await body(req);
    let rawNames: unknown[] = [];
    if (Array.isArray(data.names)) rawNames = data.names;
    else if (data.name) rawNames = [data.name];
    else return err("请提供玩家名（names 数组或 name）", 400);

    const names = rawNames.map(cleanName).filter(Boolean);
    if (names.length === 0) return err("玩家名为空或格式不正确", 400);

    // === 批量处理（一次查询替代循环 N+1） ===
    // 1) 批量反查注册用户：名字同时匹配 littleskin_id / minecraft_username
    const namePh = names.map(() => "?").join(",");
    const userRows = queryAll(
      db,
      `SELECT u.id, u.littleskin_id, p.minecraft_username FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.deleted_at IS NULL AND (u.littleskin_id IN (${namePh}) OR p.minecraft_username IN (${namePh}))`,
      [...names, ...names]
    );
    const userByName = new Map<string, { id: number; littleskin_id: string }>();
    for (const r of userRows) {
      const uid = Number(r.id);
      if (r.littleskin_id) userByName.set(String(r.littleskin_id), { id: uid, littleskin_id: String(r.littleskin_id) });
      if (r.minecraft_username) userByName.set(String(r.minecraft_username), { id: uid, littleskin_id: String(r.littleskin_id || "") });
    }

    // 2) 批量读取该活动已有的报名记录（注册用户按 user_id、游客按 littleskin_id）→ 一次性去重
    const userIds = [...new Set([...userByName.values()].map((u) => u.id))];
    const existingUserRegs = new Set<number>();
    if (userIds.length > 0) {
      const userPh = userIds.map(() => "?").join(",");
      for (const r of queryAll(db, `SELECT user_id FROM registrations WHERE event_id = ? AND user_id IN (${userPh})`, [id, ...userIds])) {
        existingUserRegs.add(Number(r.user_id));
      }
    }
    const existingGuestRegs = new Set<string>();
    for (const r of queryAll(db, `SELECT littleskin_id FROM registrations WHERE event_id = ? AND user_id = 0 AND littleskin_id IN (${namePh})`, [id, ...names])) {
      existingGuestRegs.add(String(r.littleskin_id));
    }

    // 3) 逐名判定插入 / 跳过（纯内存操作）
    const toInsert: { userId: number; littleskinId: string }[] = [];
    const added: string[] = [];
    const skipped: string[] = [];
    for (const name of names) {
      const user = userByName.get(name);
      const userId = user ? user.id : 0;
      const littleskinId = user ? user.littleskin_id || name : name;
      const dup = userId > 0 ? existingUserRegs.has(userId) : existingGuestRegs.has(name);
      if (dup) { skipped.push(name); continue; }
      toInsert.push({ userId, littleskinId });
      added.push(name);
      // 占位，防止同名重复提交
      if (userId > 0) existingUserRegs.add(userId); else existingGuestRegs.add(name);
    }

    // 4) 单条多值 INSERT 批量写入
    if (toInsert.length > 0) {
      const values = toInsert.map(() => "(?, ?, ?, '')").join(",");
      const flat: any[] = [];
      for (const it of toInsert) flat.push(id, it.userId, it.littleskinId);
      execute(db, `INSERT INTO registrations (event_id, user_id, littleskin_id, school) VALUES ${values}`, flat);
    }
    saveDbSync();

    // 5) 管理员手动添加报名同样发放报名奖励积分（预编译语句循环写入，无查询）
    const addedUserIds = [...new Set(toInsert.filter((it) => it.userId > 0).map((it) => it.userId))];
    const updStmt = db.prepare("UPDATE profiles SET points = points + 10 WHERE user_id = ?");
    const logStmt = db.prepare("INSERT INTO points_log (user_id, points, type, reason) VALUES (?, 10, 'earn', ?)");
    for (const uid of addedUserIds) {
      updStmt.run(uid);
      logStmt.run(uid, `管理员代报名：${event.title}`);
    }
    saveDbSync();

    return ok({ message: `已添加 ${added.length} 人，跳过 ${skipped.length} 人`, added, skipped });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "添加报名玩家失败", 500);
  }
}

// DELETE /api/events/[id]/players — 管理员移除报名玩家
// body: { registration_id: number } 或 { name: string }
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const data = await body(req);
    let removed = 0;
    if (data.registration_id) {
      const reg = queryOne(db, "SELECT id FROM registrations WHERE id = ? AND event_id = ?", [data.registration_id, id]);
      if (reg) {
        execute(db, "DELETE FROM registrations WHERE id = ?", [data.registration_id]);
        removed = 1;
      }
    } else if (data.name) {
      const name = cleanName(data.name);
      if (!name) return err("玩家名为空", 400);
      // 同时匹配注册用户（按名字反查 user_id）与游客
      const user = queryOne(
        db,
        `SELECT u.id FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         WHERE (u.littleskin_id = ? OR p.minecraft_username = ?) AND u.deleted_at IS NULL
         LIMIT 1`,
        [name, name]
      );
      if (user) {
        removed = execute(db, "DELETE FROM registrations WHERE event_id = ? AND user_id = ?", [id, user.id]);
      } else {
        removed = execute(db, "DELETE FROM registrations WHERE event_id = ? AND user_id = 0 AND littleskin_id = ?", [id, name]);
      }
    } else {
      return err("请提供 registration_id 或 name", 400);
    }

    saveDbSync();
    if (removed === 0) return err("未找到对应的报名记录", 404);
    return ok({ message: "已移除报名" });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "移除报名玩家失败", 500);
  }
}
