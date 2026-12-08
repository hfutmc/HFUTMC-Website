"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { CommunityStats } from "@/lib/community-stats";

const REFRESH_INTERVAL = 30_000;

export function HomeStats({ initialStats }: { initialStats?: CommunityStats }) {
  const [stats, setStats] = useState(initialStats);

  useEffect(() => {
    let request: AbortController | undefined;
    let lastRefresh = initialStats ? Date.now() : 0;

    async function refresh() {
      if (document.hidden || request || Date.now() - lastRefresh < REFRESH_INTERVAL) return;
      lastRefresh = Date.now();
      const controller = new AbortController();
      request = controller;

      try {
        const response = await fetch("/api/community-stats", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const { data } = (await response.json()) as { data: CommunityStats };
        if (!controller.signal.aborted) setStats(data);
      } catch {
        // Keep the last successful count if a refresh fails.
      } finally {
        request = undefined;
      }
    }

    void refresh();
    const interval = window.setInterval(refresh, REFRESH_INTERVAL);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      request?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [initialStats]);

  return (
    <div className="home-hero__stats">
      <div><strong>{stats?.members ?? "—"}</strong><span>社区成员</span></div>
      <div><strong>{stats?.events ?? "—"}</strong><span>精彩活动</span></div>
      <Link href="/servers/overview" className="home-stats-server"><strong>{stats?.servers ?? "—"}</strong><span>服务器</span></Link>
    </div>
  );
}
