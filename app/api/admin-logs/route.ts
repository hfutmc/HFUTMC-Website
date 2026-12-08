import { NextRequest } from "next/server";
import { getDb, queryAll, queryValue, saveDbSync, execute } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { searchParams } = new URL(req.url);

    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const page_size = Math.max(1, Math.min(100, parseInt(searchParams.get("page_size") || "20") || 20));
    const status_code = searchParams.get("status_code");
    const slow_only = searchParams.get("slow_only") === "true";

    let whereClause = "WHERE 1=1";
    const whereParams: any[] = [];

    if (status_code) {
      // 非数字会得到 NaN，绑定进 SQL 会直接抛错（500），这里忽略非法值
      const code = parseInt(status_code);
      if (!Number.isNaN(code)) {
        whereClause += " AND status_code >= ?";
        whereParams.push(code);
      }
    }
    if (slow_only) {
      whereClause += " AND duration_ms > 1000";
    }

    const total = queryValue<number>(
      db,
      `SELECT COUNT(*) FROM admin_logs ${whereClause}`,
      whereParams
    ) || 0;

    const offset = (page - 1) * page_size;
    const items = queryAll(
      db,
      `SELECT * FROM admin_logs ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...whereParams, page_size, offset]
    );

    return ok({ items, total, page, page_size });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "获取管理日志失败");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();

    const { searchParams } = new URL(req.url);
    const days = Math.max(1, parseInt(searchParams.get("days") || "90") || 90);

    // created_at 由 SQLite CURRENT_TIMESTAMP 写入，格式为 "YYYY-MM-DD HH:MM:SS"（UTC，无 T/Z）。
    // 直接绑定 toISOString()（"...T...Z"）会导致字符串比较在同一日期上永远为真，
    // 把截止日当天的日志一并删掉，这里统一成与库内一致的格式。
    const cutoff = new Date(Date.now() - days * 86400000).toISOString().slice(0, 19).replace("T", " ");

    // 先统计将要删除的数量
    const count = queryValue<number>(
      db,
      "SELECT COUNT(*) FROM admin_logs WHERE created_at < ?",
      [cutoff]
    ) || 0;

    execute(db, "DELETE FROM admin_logs WHERE created_at < ?", [cutoff]);

    saveDbSync();

    return ok({ message: `已清理 ${count} 条日志`, deleted: count });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "清理日志失败");
  }
}
