"use client";

import { useEffect, useState, useCallback } from "react";
import { fetcher } from "@/lib";
import type { AdminLogItem } from "@/types";
import { LoadingBox, Th, Td, formatTime } from "./admin-shared";
import { mcConfirm } from "@/lib/mc-modal-global";

type AdminLogListResp = { items: AdminLogItem[]; total: number; page: number; page_size: number };

export function LogTab() {
  const [items, setItems] = useState<AdminLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [onlySlow, setOnlySlow] = useState(false);
  const [clearing, setClearing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("page_size", String(pageSize));
      if (onlyErrors) params.set("status_code", "500");
      if (onlySlow) params.set("slow_only", "true");
      const data = await fetcher<AdminLogListResp>(`/api/admin-logs?${params.toString()}`);
      setItems(data.items || []);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, onlyErrors, onlySlow]);

  useEffect(() => { load(); }, [load]);

  async function clearLogs() {
    if (!(await mcConfirm("确定清理 90 天前的日志？"))) return;
    setClearing(true);
    setError("");
    try {
      await fetcher("/api/admin-logs?days=90", { method: "DELETE" });
      setPage(1);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "清理失败");
    } finally {
      setClearing(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (loading) return <LoadingBox />;

  return (
    <div className="space-y-4">
      <div className="mc-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => { setOnlyErrors((v) => !v); setPage(1); }}
            className="mc-tag text-xs"
            style={onlyErrors ? { backgroundColor: "var(--mc-red)" } : {}}
          >
            仅显示错误 (≥500)
          </button>
          <button
            onClick={() => { setOnlySlow((v) => !v); setPage(1); }}
            className="mc-tag text-xs"
            style={onlySlow ? { backgroundColor: "var(--mc-gold)", color: "var(--mc-text)" } : {}}
          >
            仅显示慢请求 (&gt;1000ms)
          </button>
          <span className="text-xs text-mc-text-light">共 {total} 条</span>
        </div>
        <button onClick={clearLogs} disabled={clearing} className="mc-btn mc-btn-stone text-xs">
          {clearing ? "清理中" : "清理 90 天前日志"}
        </button>
      </div>

      {error && <div className="mc-panel p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>{error}</div>}

      {items.length === 0 ? (
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">暂无日志数据</div>
      ) : (
        <div className="mc-panel overflow-x-auto p-0">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: "var(--mc-green-dark)" }}>
                <Th>时间</Th><Th>用户</Th><Th>方法</Th><Th>路径</Th><Th>状态码</Th><Th>耗时</Th><Th>IP</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((log) => {
                const isErr = log.status_code >= 500;
                const isSlow = log.duration_ms > 1000;
                return (
                  <tr key={log.id} className="border-t-2 border-mc-text/20">
                    <Td><span className="text-xs text-mc-text-light">{formatTime(log.created_at)}</span></Td>
                    <Td><span className="text-xs text-mc-text-light">{log.username || log.user_id}</span></Td>
                    <Td><span className="mc-tag text-xs">{log.method}</span></Td>
                    <Td><code className="break-all text-xs text-mc-text-light">{log.path}</code></Td>
                    <Td>
                      <span className="mc-tag text-xs" style={isErr ? { backgroundColor: "var(--mc-red)", color: "#fff" } : {}}>
                        {log.status_code}
                      </span>
                    </Td>
                    <Td>
                      <span className="text-xs" style={isSlow ? { color: "var(--mc-text)", backgroundColor: "var(--mc-gold)", padding: "0.1rem 0.4rem" } : { color: "var(--mc-text-light)" }}>
                        {log.duration_ms}ms
                      </span>
                    </Td>
                    <Td><span className="text-xs text-mc-text-light">{log.ip || "—"}</span></Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="mc-btn mc-btn-stone text-xs">上一页</button>
          <span className="mc-title text-xs text-mc-text">{page} / {totalPages}</span>
          <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="mc-btn mc-btn-stone text-xs">下一页</button>
        </div>
      )}
    </div>
  );
}
