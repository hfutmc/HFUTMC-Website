"use client";

import { useEffect, useState, useCallback } from "react";
import { fetcher, useAuth } from "@/lib";
import { GoldOutlined } from "@ant-design/icons";

interface PointsLogItem {
  id: number;
  points: number;
  type: "earn" | "spend";
  reason: string;
  created_at: string;
}

export default function CreditsPage() {
  const { user, loading: authLoading } = useAuth();
  const [balance, setBalance] = useState(0);
  const [items, setItems] = useState<PointsLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetcher<{ balance: number; logs: PointsLogItem[] }>("/api/user/balance");
      setBalance(data.balance || 0);
      setItems(data.logs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (authLoading) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel p-8 text-center">
          <span className="mc-title text-sm text-mc-text">加载中...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel mb-6 p-6">
          <div className="flex items-center gap-4">
            <span className="text-4xl" aria-hidden><GoldOutlined /></span>
            <h1 className="mc-title text-xl text-mc-text">积分详情</h1>
          </div>
        </div>
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">
          游客无法获取积分，请先<u className="text-mc-green cursor-pointer">注册</u>。
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      <div className="mc-panel mb-6 p-6">
        <div className="flex items-center gap-4">
          <span className="text-4xl" aria-hidden><GoldOutlined /></span>
          <h1 className="mc-title text-xl text-mc-text">积分详情</h1>
        </div>
      </div>

      {error && (
        <div className="mc-panel mb-4 p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>
          {error}
        </div>
      )}

      {!loading && (
        <div className="mc-panel mb-4 p-4 text-center">
          <span className="mc-title text-xs text-mc-text-light">当前积分余额：</span>
          <span className="mc-title text-2xl text-mc-green" style={{ color: "var(--mc-gold)" }}>{balance}</span>
        </div>
      )}

      {/* 获取规则入口 */}
      <div className="mc-panel mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="text-xs text-mc-text-light">
          <GoldOutlined /> 想赚更多积分？
        </div>
        <a href="/points-rules" className="mc-btn text-xs">查看积分获取规则</a>
      </div>

      {loading ? (
        <div className="mc-panel p-8 text-center">
          <span className="mc-title text-sm text-mc-text">加载中...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">暂无积分记录</div>
      ) : (
        <div className="mc-panel overflow-x-auto p-0">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: "var(--mc-green-dark)" }}>
                <th className="px-3 py-2"><span className="mc-title text-xs text-white">时间</span></th>
                <th className="px-3 py-2"><span className="mc-title text-xs text-white">变动</span></th>
                <th className="px-3 py-2"><span className="mc-title text-xs text-white">原因</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => (
                <tr key={item.id || i} className="border-t-2 border-mc-text/20">
                  <td className="px-3 py-2 text-xs text-mc-text-light">
                    {new Date(item.created_at).toLocaleString("zh-CN", { hour12: false })}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className="mc-tag text-xs"
                      style={{
                        backgroundColor: item.type === "earn" ? "var(--mc-green)" : "var(--mc-red)",
                        color: "#fff",
                      }}
                    >
                      {item.type === "earn" ? "+" : ""}{item.points}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-mc-text-light">{item.reason || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
