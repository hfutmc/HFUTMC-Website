import { NextRequest } from "next/server";
import { getDb, queryOne, execute, lastId, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";
import { completeOnboardingStep } from "@/lib/onboarding";

async function body(req: NextRequest) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await getDb();
    const { id: eventId } = await params;

    const event = queryOne(
      db,
      "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL",
      [eventId]
    );
    if (!event) return err("活动不存在", 404);
    if (event.status === "ended" || event.status === "interrupted") {
      return err("活动已结束或中断，无法报名", 400);
    }

    const user = getAuthUser(req);
    const data = await body(req);

    let userId: number;
    let littleskinId: string;
    let school: string;

    if (user) {
      userId = user.user_id;

      // Check not already registered
      const existingReg = queryOne(
        db,
        "SELECT * FROM registrations WHERE event_id = ? AND user_id = ?",
        [eventId, userId]
      );
      if (existingReg) return err("您已报名该活动", 400);
      littleskinId = data.littleskin_id || user.littleskin_id || "";
      school = data.school || "";

      // Auto-fill from profile
      if (!data.school) {
        const profile = queryOne(db, "SELECT school FROM profiles WHERE user_id = ?", [userId]);
        if (profile?.school) {
          school = profile.school;
        }
      }
      if (!data.littleskin_id) {
        littleskinId = user.littleskin_id || "";
      }
    } else {
      // Guest registration
      userId = 0;
      littleskinId = data.littleskin_id || "";
      school = data.school || "";

      if (!littleskinId) return err("请填写 LittleSkin 角色名", 400);
      if (!school) return err("请填写学校", 400);

      // 游客按 LittleSkin 角色名查重（同活动同名不可重复报名）
      const existingGuest = queryOne(
        db,
        "SELECT * FROM registrations WHERE event_id = ? AND user_id = 0 AND littleskin_id = ?",
        [eventId, littleskinId]
      );
      if (existingGuest) return err("您已报名该活动", 400);
    }

    execute(
      db,
      `INSERT INTO registrations (event_id, user_id, littleskin_id, school) VALUES (?, ?, ?, ?)`,
      [eventId, userId, littleskinId, school]
    );

    const id = lastId(db);
    saveDbSync();

    // 每次报名奖励 10 粒积分（仅登录用户有账号；游客 userId=0 不发）
    if (userId > 0) {
      execute(db, "UPDATE profiles SET points = points + 10 WHERE user_id = ?", [userId]);
      execute(
        db,
        "INSERT INTO points_log (user_id, points, type, reason) VALUES (?, 10, 'earn', ?)",
        [userId, `报名活动：${event.title}`],
      );
      completeOnboardingStep(db, userId, "registration");
    }

    const registration = queryOne(db, "SELECT * FROM registrations WHERE id = ?", [id]);
    return ok({ message: "报名成功", registration });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "报名失败", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const { id: eventId } = await params;

    const existingReg = queryOne(
      db,
      "SELECT * FROM registrations WHERE event_id = ? AND user_id = ?",
      [eventId, user.user_id]
    );
    if (!existingReg) return err("您未报名该活动", 404);

    execute(
      db,
      "DELETE FROM registrations WHERE event_id = ? AND user_id = ?",
      [eventId, user.user_id]
    );
    saveDbSync();

    return ok({ message: "已取消报名" });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "取消报名失败", 500);
  }
}
