import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// GET /api/events/[id]/ratings — 获取当前用户的评分 + 活动平均分
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = getAuthUser(req);
    const db = await getDb();
    const { id } = await params;

    const event = queryOne(db, "SELECT id FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!event) return err("活动不存在", 404);

    // 平均分和评分人数
    const avgRow = queryOne(
      db,
      "SELECT AVG(rating) as avg, COUNT(*) as cnt FROM event_ratings WHERE event_id = ?",
      [id],
    );
    const average = Math.round(((avgRow?.avg as number) || 0) * 10) / 10;
    const count = (avgRow?.cnt as number) || 0;

    // 当前用户的评分
    let myRating = 0;
    if (user) {
      const myRow = queryOne(
        db, "SELECT rating FROM event_ratings WHERE event_id = ? AND user_id = ?", [id, user.user_id],
      );
      myRating = (myRow?.rating as number) || 0;
    }

    return ok({ rating: myRating, average, count });
  } catch (e: any) {
    return err(e.message || "获取评分失败", 500);
  }
}

// PUT /api/events/[id]/ratings — 提交或更新评分（需登录且已报名）
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const { id } = await params;

    const event = queryOne(db, "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!event) return err("活动不存在", 404);

    // 检查是否已报名
    const reg = queryOne(db, "SELECT id FROM registrations WHERE event_id = ? AND user_id = ?", [id, user.user_id]);
    if (!reg) return err("请先报名该活动后再评分", 403);

    const data = await body(req);
    const rating = parseInt(data.rating);
    if (isNaN(rating) || rating < 1 || rating > 5) {
      return err("评分必须在 1-5 之间");
    }

    // UPSERT: 每人每个活动只能评一次
    const existing = queryOne(
      db, "SELECT id FROM event_ratings WHERE event_id = ? AND user_id = ?", [id, user.user_id],
    );

    if (existing) {
      execute(
        db,
        "UPDATE event_ratings SET rating = ?, updated_at = CURRENT_TIMESTAMP WHERE event_id = ? AND user_id = ?",
        [rating, id, user.user_id],
      );
    } else {
      execute(
        db,
        "INSERT INTO event_ratings (event_id, user_id, rating) VALUES (?, ?, ?)",
        [id, user.user_id, rating],
      );
    }
    saveDbSync();

    // 返回最新的平均分
    const avgRow = queryOne(
      db, "SELECT AVG(rating) as avg, COUNT(*) as cnt FROM event_ratings WHERE event_id = ?", [id],
    );
    const average = Math.round(((avgRow?.avg as number) || 0) * 10) / 10;
    const count = (avgRow?.cnt as number) || 0;

    return ok({ rating, average, count });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "提交评分失败", 500);
  }
}
