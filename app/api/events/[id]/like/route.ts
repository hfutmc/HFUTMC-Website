import { NextRequest } from "next/server";
import { getDb, queryOne, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await getDb();
    const { id } = await params;

    const event = queryOne(db, "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!event) return err("活动不存在", 404);

    execute(db, "UPDATE events SET likes = likes + 1 WHERE id = ?", [id]);
    saveDbSync();

    return ok({ message: "已点赞" });
  } catch (e: any) {
    return err(e.message || "点赞失败", 500);
  }
}
