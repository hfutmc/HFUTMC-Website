import { NextRequest } from "next/server";
import { getDb, queryOne, execute, lastId, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { hashPassword, signToken } from "@/lib/auth-utils";
import { enrollOnboarding } from "@/lib/onboarding";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

export async function POST(req: NextRequest) {
  const { littleskin_id, password, school, qq_number, bio } = await body(req);

  if (!littleskin_id || typeof littleskin_id !== "string" || littleskin_id.length < 2 || littleskin_id.length > 64) {
    return err("littleskin_id 长度需在 2-64 字符之间", 400);
  }
  if (!password || typeof password !== "string" || password.length < 6 || password.length > 64) {
    return err("password 长度需在 6-64 字符之间", 400);
  }
  // 学校必填（用于活动报名时快速回填）
  if (!school || typeof school !== "string" || !school.trim() || school.trim().length > 100) {
    return err("学校为必填项（100 字以内）", 400);
  }
  if (qq_number !== undefined && qq_number !== null && String(qq_number).trim().length > 30) {
    return err("QQ 号过长", 400);
  }
  if (bio !== undefined && bio !== null && String(bio).length > 500) {
    return err("个人简介过长（500 字以内）", 400);
  }

  const db = await getDb();

  const existing = queryOne(db, "SELECT id FROM users WHERE littleskin_id = ? AND deleted_at IS NULL", [littleskin_id]);
  if (existing) {
    return err("该 littleskin_id 已被注册", 409);
  }

  const password_hash = hashPassword(password);
  execute(db, "INSERT INTO users (littleskin_id, password_hash, role) VALUES (?, ?, ?)", [littleskin_id, password_hash, "user"]);
  const user_id = lastId(db);

  // 注册即写入资料（学校必填；QQ/简介选填，用于活动报名快速回填与发放奖励联系）
  execute(
    db,
    "INSERT INTO profiles (user_id, school, qq_number, bio) VALUES (?, ?, ?, ?)",
    [user_id, school.trim(), (qq_number ?? "").toString().trim(), (bio ?? "").trim()]
  );

  // 首次注册奖励 30 粒积分（写入流水，可在「积分详情」查看）
  execute(db, "UPDATE profiles SET points = 30 WHERE user_id = ?", [user_id]);
  execute(db, "INSERT INTO points_log (user_id, points, type, reason) VALUES (?, 30, 'earn', '首次注册奖励')", [user_id]);
  enrollOnboarding(db, user_id);

  const token = signToken({ user_id, littleskin_id, role: "user" });

  saveDbSync();

  return ok({ token, user: { id: user_id, littleskin_id, role: "user" } }, 201);
}
