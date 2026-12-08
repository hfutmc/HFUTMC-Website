import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";
import { comparePassword, hashPassword } from "@/lib/auth-utils";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// POST /api/auth/password — 修改当前登录用户的密码（需登录）
export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  const { old_password, new_password } = await body(req);

  if (!old_password || typeof old_password !== "string") {
    return err("请输入当前密码", 400);
  }
  if (!new_password || typeof new_password !== "string" || new_password.length < 6 || new_password.length > 64) {
    return err("新密码长度需在 6-64 字符之间", 400);
  }

  const db = await getDb();
  const row = queryOne(
    db,
    "SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL",
    [user.user_id],
  );
  if (!row) return err("用户不存在", 404);

  if (!comparePassword(old_password, row.password_hash)) {
    return err("当前密码错误", 400);
  }

  execute(
    db,
    "UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [hashPassword(new_password), user.user_id],
  );
  saveDbSync();

  return ok({ message: "密码修改成功" });
}
