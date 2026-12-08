import { NextRequest } from "next/server";
import { getDb, queryOne, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { comparePassword, signToken } from "@/lib/auth-utils";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

export async function POST(req: NextRequest) {
  const { littleskin_id, password } = await body(req);

  if (!littleskin_id || !password) {
    return err("请提供 littleskin_id 和 password", 400);
  }

  const db = await getDb();

  const user = queryOne(db, "SELECT id, littleskin_id, password_hash, role, created_at FROM users WHERE littleskin_id = ? AND deleted_at IS NULL", [littleskin_id]);
  if (!user) {
    return err("用户名或密码错误", 401);
  }

  if (!comparePassword(password, user.password_hash)) {
    return err("用户名或密码错误", 401);
  }

  const token = signToken({ user_id: user.id, littleskin_id: user.littleskin_id, role: user.role });

  saveDbSync();

  return ok({
    token,
    user: { id: user.id, littleskin_id: user.littleskin_id, role: user.role, created_at: user.created_at },
  });
}
