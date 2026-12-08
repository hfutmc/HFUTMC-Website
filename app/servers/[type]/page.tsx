"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import { fetcher } from "@/lib";
import { SERVER_STATUS_LABEL } from "@/types";
import type { ServerItem, ServerStatus } from "@/types";

function statusBg(status: ServerStatus): string {
  switch (status) {
    case "online": return "var(--mc-green)";
    case "offline": return "var(--mc-stone)";
    case "maintaining": return "var(--mc-gold)";
    case "closed": return "var(--mc-red)";
    default: return "var(--mc-stone)";
  }
}

function statusFg(status: ServerStatus): string {
  return status === "maintaining" ? "var(--mc-text)" : "#fff";
}

interface ServerConfig {
  apiType: string;
  title: string;
  emptyText: string;
  showOnlineCount: boolean;
}

const SERVER_CONFIGS: Record<string, ServerConfig> = {
  main: { apiType: "main", title: "天逸运维的主服", emptyText: "暂无主服数据", showOnlineCount: true },
  "long-term": { apiType: "long_term", title: "长期服", emptyText: "暂无长期服", showOnlineCount: false },
  "short-term": { apiType: "short_term", title: "短期服", emptyText: "暂无短期服", showOnlineCount: false },
  survival: { apiType: "", title: "生存服", emptyText: "生存服内容建设中，敬请期待", showOnlineCount: false },
  "mirror-survival": { apiType: "", title: "镜像服", emptyText: "镜像服内容建设中，敬请期待", showOnlineCount: false },
  creative: { apiType: "", title: "创造服", emptyText: "创造服内容建设中，敬请期待", showOnlineCount: false },
  hfut: { apiType: "", title: "校园复原服", emptyText: "校园复原服内容建设中，敬请期待", showOnlineCount: false },
  "mini-games": { apiType: "", title: "小游戏服", emptyText: "小游戏服内容建设中，敬请期待", showOnlineCount: false },
  "slime-fun": { apiType: "", title: "粘液科技服", emptyText: "粘液科技服内容建设中，敬请期待", showOnlineCount: false },
  preview: { apiType: "", title: "地图预览", emptyText: "地图预览功能建设中", showOnlineCount: false },
};

export default function ServerTypePage() {
  const params = useParams();
  const type = (params.type as string) || "main";
  const cfg = SERVER_CONFIGS[type] || SERVER_CONFIGS.main;

  const [items, setItems] = useState<ServerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // preview 不请求 API
      if (type === "preview") {
        setItems([]);
        setLoading(false);
        return;
      }
      const data = await fetcher<{ items: ServerItem[] }>(`/api/servers?type=${cfg.apiType}`);
      setItems(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [type, cfg.apiType]);

  useEffect(() => { load(); }, [load]);

  async function copyAddress(id: number, address: string) {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {}
  }

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      <div className="mc-panel mb-6 p-6">
        <div className="flex items-center gap-4">
          <span className="text-4xl" aria-hidden>🥔</span>
          <h1 className="mc-title text-xl text-mc-text">{cfg.title}</h1>
        </div>
      </div>

      {error && <div className="mc-panel mb-4 p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>{error}</div>}

      {loading ? (
        <div className="mc-panel p-8 text-center">
          <span className="mc-title text-sm text-mc-text">
            加载中<span className="mc-loading-dot">.</span>
            <span className="mc-loading-dot" style={{ animationDelay: "0.2s" }}>.</span>
            <span className="mc-loading-dot" style={{ animationDelay: "0.4s" }}>.</span>
          </span>
        </div>
      ) : items.length === 0 ? (
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">{cfg.emptyText}</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((s) => (
            <div key={s.id} className="mc-card p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="mc-title text-sm text-mc-text">{s.name}</h2>
                <span className="mc-tag text-xs" style={{ backgroundColor: statusBg(s.status), color: statusFg(s.status) }}>
                  {SERVER_STATUS_LABEL[s.status]}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <span className="mc-title text-xs text-mc-text">地址:</span>
                <code className="break-all text-xs text-mc-text-light">{s.address || "—"}</code>
                {s.address && (
                  <button onClick={() => copyAddress(s.id, s.address)} className="mc-btn mc-btn-stone px-2 py-1 text-xs" title="复制地址">
                    {copiedId === s.id ? "已复制" : "复制"}
                  </button>
                )}
              </div>

              {s.description && <p className="mt-2 text-xs leading-relaxed text-mc-text-light">{s.description}</p>}

              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                <span><span className="mc-title text-mc-text">版本:</span> <span className="text-mc-text-light">{s.version || "—"}</span></span>
                {cfg.showOnlineCount ? (
                  <span><span className="mc-title text-mc-text">在线人数:</span> <span className="text-mc-text-light">{s.online_count} / {s.max_players}</span></span>
                ) : (
                  <span><span className="mc-title text-mc-text">最大人数:</span> <span className="text-mc-text-light">{s.max_players}</span></span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
