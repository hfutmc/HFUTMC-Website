"use client";

import { useState, useEffect, useCallback } from "react";
import { fetcher, useAuth } from "@/lib";
import { mcAlert } from "@/lib/mc-modal-global";

interface RatingData {
  rating: number; average: number; count: number;
}

/** 活动评分面板：登录即可评分（不受活动结束/中断状态限制），每人每活动评一次 */
export function RatingPanel({ eventId, compact = false }: { eventId: number; compact?: boolean }) {
  const { user } = useAuth();
  const [rating, setRating] = useState<RatingData | null>(null);
  const [myRating, setMyRating] = useState(0);
  const [ratingHover, setRatingHover] = useState(0);

  const load = useCallback(async () => {
    try {
      const d = await fetcher<RatingData>(`/api/events/${eventId}/ratings`);
      setRating(d);
      setMyRating(d.rating || 0);
    } catch {}
  }, [eventId]);

  useEffect(() => { load(); }, [load]);

  async function submitRating(v: number) {
    if (!user) { await mcAlert("请先登录"); return; }
    try {
      const d = await fetcher<RatingData>(`/api/events/${eventId}/ratings`, {
        method: "PUT", body: JSON.stringify({ rating: v }),
      });
      setRating(d);
      setMyRating(v);
    } catch (err) {
      await mcAlert(err instanceof Error ? err.message : "评分失败");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {rating && rating.count > 0 ? (
        <span className="mc-title" style={{ color: "#c9a227", fontSize: compact ? "0.9rem" : "1.35rem" }}>
          {"★".repeat(Math.round(rating.average)) + "☆".repeat(5 - Math.round(rating.average))}
        </span>
      ) : (
        <span className="mc-title text-mc-stone" style={{ fontSize: compact ? "0.9rem" : "1.35rem" }}>☆☆☆☆☆</span>
      )}
      <span className="text-sm" style={{ color: "var(--mc-text-light)" }}>
        {rating ? `${rating.average.toFixed(1)} 分 (${rating.count} 人)` : "暂无评分"}
      </span>
      <span className="text-sm" style={{ color: "var(--mc-text-light)" }}>| 我的评分：</span>
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            className="text-xl transition-transform hover:scale-125"
            style={{ color: star <= (ratingHover || myRating) ? "#c9a227" : "var(--mc-stone)" }}
            onMouseEnter={() => setRatingHover(star)}
            onMouseLeave={() => setRatingHover(0)}
            onClick={() => submitRating(star)}
            title={`${star} 分`}
          >★</button>
        ))}
      </div>
      {myRating > 0 && <span className="text-sm" style={{ color: "var(--mc-text-light)" }}>{myRating} 分</span>}
    </div>
  );
}
