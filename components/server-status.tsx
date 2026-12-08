"use client";

import { useEffect, useState } from "react";
import { fetcher } from "@/lib";

// 活动服务器在线状态：实时拉取 /api/server/status（Minecraft SLP 协议），30 秒自动刷新
export function ServerStatus() {
  const [data, setData] = useState<{ online: boolean; players?: number; max?: number; version?: string } | null>(null);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    const load = () => {
      fetcher<{ online: boolean; players?: number; max?: number; version?: string }>("/api/server/status")
        .then((d) => {
          if (cancelled) return;
          setData(d);
          setError(false);
        })
        .catch(() => {
          if (!cancelled) setError(true);
        });
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [expanded]);

  return (
    <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}
      className="mc-panel site-disclosure mb-6 max-w-lg px-4 py-2">
      <summary className="mc-title">活动服务器状态</summary>
      <div className="flex items-center gap-3 pb-2 text-sm">
        <span
          aria-hidden="true"
          className="inline-block h-3 w-3 shrink-0 rounded-full"
          style={{
            background: error || !data ? "var(--mc-stone)" : data.online ? "var(--mc-green)" : "var(--mc-red)",
            boxShadow: !error && data?.online ? "0 0 8px var(--mc-green)" : "none",
          }}
        />
        <div className="text-mc-text-light">
          {error
            ? "状态获取失败"
            : !data
              ? "查询中..."
              : data.online
                ? `在线 ${data.players} / ${data.max} 人${data.version ? ` · ${data.version}` : ""}`
                : "离线 / 未开启（请稍后再试）"}
        </div>
      </div>
    </details>
  );
}
