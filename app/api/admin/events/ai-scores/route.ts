/**
 * 批量生成活动 AI 评分（管理员）
 *
 * GET  /api/admin/events/ai-scores   统计：已评 / 待评数量
 * POST /api/admin/events/ai-scores   批量生成
 *      body: { ids?: number[], limit?: number }
 *      - 传 ids 时只处理这些活动
 *      - 不传 ids 时自动挑选「已结束但还没有评分」的活动，按时间倒序
 */

import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll } from "@/lib/db";
import { requireAdmin } from "@/lib/api-auth";
import { ok, err } from "@/lib/response";
import { generateEventAiScore } from "@/lib/event-score";

// 批量循环会串行调用模型，给足执行时间
export const maxDuration = 300;

const MAX_BATCH = 10;

export async function GET(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();

    const ended = queryOne(
      db,
      "SELECT COUNT(*) AS cnt FROM events WHERE deleted_at IS NULL AND status = 'ended'",
    )?.cnt as number || 0;

    const scored = queryOne(
      db,
      `SELECT COUNT(DISTINCT s.event_id) AS cnt FROM event_ai_scores s
       JOIN events e ON e.id = s.event_id
       WHERE e.deleted_at IS NULL AND e.status = 'ended'`,
    )?.cnt as number || 0;

    return ok({ ended, scored, pending: Math.max(0, ended - scored) });
  } catch (e: any) {
    if (e?.status) return err(e.message, e.status);
    return err(e?.message || "读取评分统计失败", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const body = await req.json().catch(() => ({}));

    const limit = Math.min(Math.max(Number(body?.limit) || 5, 1), MAX_BATCH);
    let ids: number[] = Array.isArray(body?.ids)
      ? body.ids.map((v: unknown) => Number(v)).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];

    if (ids.length === 0) {
      // regenerate=true 时忽略已有评分，优先重算「评分次数最少」的活动，
      // 这样连续多次调用会自然轮转覆盖全部活动，而不是反复重算同一批
      const sql = body?.regenerate
        ? `SELECT e.id FROM events e
           WHERE e.deleted_at IS NULL AND e.status = 'ended'
           ORDER BY (SELECT COUNT(*) FROM event_ai_scores s WHERE s.event_id = e.id) ASC, e.id ASC
           LIMIT ?`
        : `SELECT e.id FROM events e
           WHERE e.deleted_at IS NULL AND e.status = 'ended'
             AND NOT EXISTS (SELECT 1 FROM event_ai_scores s WHERE s.event_id = e.id)
           ORDER BY date(COALESCE(e.start_time, e.created_at)) DESC
           LIMIT ?`;
      const rows = queryAll(db, sql, [limit]);
      ids = rows.map((r) => Number(r.id));
    } else {
      ids = ids.slice(0, MAX_BATCH);
    }

    if (ids.length === 0) {
      return ok({ generated: 0, failed: [], message: "没有待评分的活动" });
    }

    // 串行执行：DeepSeek 免费额度对并发较敏感，逐条更稳
    const generated: Array<{ event_id: number; total_score: number }> = [];
    const failed: Array<{ event_id: number; error: string }> = [];

    for (const id of ids) {
      try {
        const score = await generateEventAiScore(id);
        generated.push({ event_id: id, total_score: score.total_score });
      } catch (e: any) {
        failed.push({ event_id: id, error: e?.message || "生成失败" });
      }
    }

    return ok({ generated, failed });
  } catch (e: any) {
    if (e?.status) return err(e.message, e.status);
    return err(e?.message || "批量生成 AI 评分失败", 500);
  }
}
