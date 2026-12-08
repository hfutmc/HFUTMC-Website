"use client";

import { useEffect, useState } from "react";
import { fetcher } from "@/lib";

interface AiScore {
  total_score: number;
  dimensions: Record<string, number>;
  summary: string;
  evidence: string[];
  comment_count: number;
  rating_count: number;
  rating_avg: number;
  created_at: string;
}

const DIMENSIONS: Array<[string, string]> = [
  ["organization", "组织执行"],
  ["fun", "趣味性"],
  ["participation", "参与度"],
  ["smoothness", "流畅度"],
];

/**
 * 活动详情页的 AI 综合评分卡片
 * 数据来自 /api/events/[id]/ai-score，未生成时整块不渲染
 */
export function EventAiScore({ eventId }: { eventId: number }) {
  const [score, setScore] = useState<AiScore | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetcher<AiScore | null>(`/api/events/${eventId}/ai-score`);
        if (!cancelled) setScore(data);
      } catch {
        // 读取失败按未生成处理，不打扰用户
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (loading || !score) return null;

  return (
    <section
      className="mb-5 border-2 p-4"
      style={{ background: "var(--mc-bg-panel)", borderColor: "rgba(42, 58, 26, 0.25)" }}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="mc-title text-base text-mc-text">AI 综合评分</span>
        <span
          className="px-1.5 py-0.5 text-xs text-mc-text-light"
          style={{ border: "1px solid rgba(42, 58, 26, 0.3)" }}
          title="由大模型根据玩家评论与评分综合生成，仅供参考"
        >
          AI 生成
        </span>
        <span className="text-xs text-mc-text-light">
          基于 {score.comment_count} 条评论 · {score.rating_count} 人评分（均分 {score.rating_avg}）
        </span>
      </div>

      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        {/* 总分 */}
        <div className="flex shrink-0 items-end gap-1">
          <span className="mc-title text-5xl leading-none text-mc-text">{Math.round(score.total_score)}</span>
          <span className="mb-1 text-sm text-mc-text-light">/ 100</span>
        </div>

        {/* 维度分 */}
        <div className="min-w-0 flex-1 space-y-1.5">
          {DIMENSIONS.map(([key, label]) => {
            const value = Math.max(0, Math.min(10, Number(score.dimensions?.[key] ?? 0)));
            return (
              <div key={key} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-mc-text-light">{label}</span>
                <span
                  className="h-2 flex-1"
                  style={{ background: "rgba(42, 58, 26, 0.15)" }}
                >
                  <span
                    className="block h-full"
                    style={{ width: `${value * 10}%`, background: "var(--mc-green)" }}
                  />
                </span>
                <span className="w-8 shrink-0 text-right text-xs text-mc-text">{value}</span>
              </div>
            );
          })}
        </div>
      </div>

      {score.summary && (
        <p className="mt-3 text-sm leading-relaxed text-mc-text">{score.summary}</p>
      )}

      {score.evidence.length > 0 && (
        <ul className="mt-2 space-y-1">
          {score.evidence.map((line, i) => (
            <li key={i} className="text-xs leading-relaxed text-mc-text-light">
              「{line}」
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
