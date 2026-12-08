import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireSuperAdmin, AuthError } from "@/lib/api-auth";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// POST /api/admin/points — 管理员给用户增减积分
export async function POST(req: NextRequest) {
  try {
    const admin = requireSuperAdmin(req);
    const db = await getDb();

    const b = await body(req);
    const user_id = b.user_id;
    const points = b.points; // 正数增加，负数扣除
    const reason = b.reason || "";

    if (!user_id) return err("用户ID不能为空");
    if (typeof points !== "number" || points === 0) return err("积分数值不合法");

    const profile = queryOne(db, "SELECT points FROM profiles WHERE user_id = ?", [user_id]);
    if (!profile) return err("用户不存在");

    const newBalance = (profile.points || 0) + points;
    if (newBalance < 0) return err("用户积分不足以扣除，当前余额 " + (profile.points || 0));

    execute(db, "UPDATE profiles SET points = ? WHERE user_id = ?", [newBalance, user_id]);
    execute(db,
      "INSERT INTO points_log (user_id, points, type, reason) VALUES (?, ?, ?, ?)",
      [user_id, points, points > 0 ? "earn" : "spend", reason]
    );
    saveDbSync();

    return ok({
      message: "操作成功",
      user_id,
      points_change: points,
      new_balance: newBalance,
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "积分操作失败");
  }
}
