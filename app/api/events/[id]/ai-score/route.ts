/**
 * 单个活动的 AI 综合评分
 *
 * GET  /api/events/[id]/ai-score   读取最新一次评分（公开，未生成返回 null）
 * POST /api/events/[id]/ai-score   生成一次评分（管理员）
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/api-auth";
import { ok, err } from "@/lib/response";
import { fetchLatestAiScore, generateEventAiScore } from "@/lib/event-score";

// 单次生成包含一次模型调用，放宽函数执行时长
export const maxDuration = 60;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const score = await fetchLatestAiScore(Number(id) || 0);
    // 评分只在管理员重新生成时变化，允许浏览器/CDN 短缓存，减少详情页重复查询
    return ok(score, 200, {
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    });
  } catch (e: any) {
    return err(e?.message || "读取 AI 评分失败", 500);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireAdmin(req);
    const { id } = await params;
    const score = await generateEventAiScore(Number(id) || 0);
    return ok(score);
  } catch (e: any) {
    if (e?.status) return err(e.message, e.status);
    return err(e?.message || "生成 AI 评分失败", 500);
  }
}
