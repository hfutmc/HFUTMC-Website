import { getDb, queryAll } from "@/lib/db";
import { err, ok, PUBLIC_CACHE } from "@/lib/response";
import type { EventType } from "@/types";

const RECENT_WINDOW_DAYS = 7;
const EVENT_TYPES = new Set<EventType>(["weekly", "festival", "inter-school", "offline", "other"]);

/** 返回最近 7 天内新增过活动的分类，供顶部活动导航显示 NEW 提示。 */
export async function GET() {
  try {
    const db = await getDb();
    const rows = queryAll(
      db,
      `SELECT type, MAX(created_at) AS latest_created_at
       FROM events
       WHERE deleted_at IS NULL
         AND datetime(created_at) >= datetime('now', '-${RECENT_WINDOW_DAYS} days')
       GROUP BY type`,
    );

    const latest: Partial<Record<EventType, string>> = {};
    for (const row of rows) {
      const type = String(row.type) as EventType;
      if (!EVENT_TYPES.has(type)) continue;
      latest[type] = String(row.latest_created_at || "");
    }

    return ok(
      { types: Object.keys(latest) as EventType[], latest, window_days: RECENT_WINDOW_DAYS },
      200,
      { "Cache-Control": PUBLIC_CACHE },
    );
  } catch (e: any) {
    return err(e.message || "获取近期活动分类失败", 500);
  }
}
