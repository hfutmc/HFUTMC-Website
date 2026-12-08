import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, queryValue, execute, lastId, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser, requireAdmin } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";
import { hasSensitive } from "@/lib/sensitive";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// GET /api/submissions — 管理员查看投稿列表
export async function GET(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { searchParams } = new URL(req.url);

    // 非数字参数会让 parseInt 得到 NaN，直接进 LIMIT/OFFSET 会整条 SQL 报错，这里回落到默认值
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(searchParams.get("page_size") || "20") || 20));
    const status = searchParams.get("status"); // pending / approved / rejected

    let whereClause = "WHERE deleted_at IS NULL";
    const whereParams: any[] = [];

    if (status) {
      whereClause += " AND status = ?";
      whereParams.push(status);
    }

    const total = queryValue<number>(
      db, `SELECT COUNT(*) FROM activity_submissions ${whereClause}`, whereParams
    ) || 0;

    const offset = (page - 1) * pageSize;
    const items = queryAll(
      db,
      `SELECT * FROM activity_submissions ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...whereParams, pageSize, offset],
    );

    return ok({ items, total, page, page_size: pageSize });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "获取投稿列表失败", 500);
  }
}

// POST /api/submissions — 用户提交投稿（需登录）
export async function POST(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const data = sanitizeStrings(await body(req), ["title", "content", "medal_slug"], 5000);

    if (!data.title?.trim()) return err("请填写活动名称");
    if (!data.content?.trim()) return err("请填写活动说明");

    // 敏感词拦截：标题 / 说明任一命中即拒绝
    if (hasSensitive(data.title)) return err("活动名称包含违规词汇，请修改后重试", 400);
    if (hasSensitive(data.content)) return err("活动说明包含违规词汇，请修改后重试", 400);

    execute(
      db,
      `INSERT INTO activity_submissions (user_id, user_name, title, content, image_url, medal_slug, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [user.user_id, user.littleskin_id, data.title.trim(), data.content.trim(), data.image_url || "", data.medal_slug || ""],
    );

    const id = lastId(db);
    saveDbSync();

    const submission = queryOne(db, "SELECT * FROM activity_submissions WHERE id = ?", [id]);
    return ok(submission, 201);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "提交投稿失败", 500);
  }
}
