"use client";

import { useBulkDelete } from "./bulk-delete";

import { useEffect, useState, useCallback } from "react";
import { fetcher } from "@/lib";
import { PRIZE_CATEGORY_LABEL, PRIZE_TYPE_LABEL } from "@/types";
import type { PrizeItem, PrizeCategory, PrizeType } from "@/types";
import { LoadingBox, Th, Td, Modal } from "./admin-shared";

type PrizeListResp = { items: PrizeItem[]; total: number; page: number; page_size: number };

const PRIZE_CATEGORIES: PrizeCategory[] = ["cape", "postcard", "cdk_mc", "cdk_dungeon2", "other"];

export function PrizeTab({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const [items, setItems] = useState<PrizeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState<PrizeCategory | "">("");
  const [grantOpen, setGrantOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("page", "1");
      params.set("page_size", "100");
      if (category) params.set("category", category);
      const data = await fetcher<PrizeListResp>(`/api/prizes?${params.toString()}`);
      setItems(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => { load(); }, [load]);

  const bulk = useBulkDelete("prizes", load);
  if (loading) return <LoadingBox />;

  return (
    <div className="space-y-4">
      <div className="mc-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mc-title text-xs text-mc-text">类别:</span>
          <button onClick={() => setCategory("")} className="mc-tag text-xs" style={category === "" ? { backgroundColor: "var(--mc-green-dark)" } : {}}>全部</button>
          {PRIZE_CATEGORIES.map((c) => (
            <button key={c} onClick={() => setCategory(c)} className="mc-tag text-xs" style={category === c ? { backgroundColor: "var(--mc-green-dark)" } : {}}>
              {PRIZE_CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        {isSuperAdmin && (
          <div className="flex gap-2">
            <button onClick={() => setCreateOpen(true)} className="mc-btn text-xs">新增奖品</button>
            <button onClick={() => setGrantOpen(true)} className="mc-btn mc-btn-dark text-xs">发放</button>
          </div>
        )}
      </div>

      {error && <div className="mc-panel p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>{error}</div>}

      {isSuperAdmin && bulk.toolbar(items.map(item => item.id))}
      {items.length === 0 ? (
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">暂无奖品数据</div>
      ) : (
        <div className="mc-panel overflow-x-auto p-0">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: "var(--mc-green-dark)" }}>
                <Th>名称</Th><Th>类别</Th><Th>类型</Th><Th>库存</Th><Th>赞助方</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id} className="border-t-2 border-mc-text/20">
                  <Td>{isSuperAdmin && bulk.select(p.id, p.name)} <span className="mc-title text-xs text-mc-text">{p.name}</span></Td>
                  <Td><span className="mc-tag text-xs">{PRIZE_CATEGORY_LABEL[p.category]}</span></Td>
                  <Td><span className="text-xs text-mc-text-light">{PRIZE_TYPE_LABEL[p.type]}</span></Td>
                  <Td><span className="text-xs text-mc-text-light">{p.remaining_quantity} / {p.total_quantity}</span></Td>
                  <Td><span className="text-xs text-mc-text-light">{p.sponsor || "—"}</span></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {grantOpen && <GrantModal prizes={items} onClose={() => setGrantOpen(false)} onDone={() => { setGrantOpen(false); load(); }} />}
      {createOpen && <CreatePrizeModal onClose={() => setCreateOpen(false)} onDone={() => { setCreateOpen(false); load(); }} />}
    </div>
  );
}

function GrantModal({ prizes, onClose, onDone }: { prizes: PrizeItem[]; onClose: () => void; onDone: () => void }) {
  const [userId, setUserId] = useState("");
  const [prizeId, setPrizeId] = useState<number | "">("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!userId.trim() || !prizeId) { setError("请填写用户 ID 并选择奖品"); return; }
    setSubmitting(true);
    setError("");
    try {
      await fetcher("/api/prizes/grant", { method: "POST", body: JSON.stringify({ user_id: Number(userId), prize_id: Number(prizeId) }) });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "发放失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title="发放奖品" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block">
          <span className="mc-title text-xs text-mc-text">用户 ID</span>
          <input className="mc-input mt-1" placeholder="输入用户 ID" value={userId} onChange={(e) => setUserId(e.target.value)} />
        </label>
        <label className="block">
          <span className="mc-title text-xs text-mc-text">选择奖品</span>
          <select className="mc-input mt-1" value={prizeId} onChange={(e) => setPrizeId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">请选择奖品</option>
            {prizes.map((p) => <option key={p.id} value={p.id}>{p.name}（剩余 {p.remaining_quantity}）</option>)}
          </select>
        </label>
        {error && <p className="text-xs text-mc-red">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={submitting} className="mc-btn text-xs">{submitting ? "发放中" : "确认发放"}</button>
          <button type="button" onClick={onClose} className="mc-btn mc-btn-stone text-xs">取消</button>
        </div>
      </form>
    </Modal>
  );
}

function CreatePrizeModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: "", type: "digital" as PrizeType, category: "cape" as PrizeCategory, total_quantity: 1, image_url: "", sponsor: "", cdk_codes: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setError("请填写奖品名称"); return; }
    setSubmitting(true);
    setError("");
    try {
      const payload: Record<string, unknown> = { name: form.name, type: form.type, category: form.category, total_quantity: Number(form.total_quantity), remaining_quantity: Number(form.total_quantity), image_url: form.image_url, sponsor: form.sponsor };
      if (form.cdk_codes.trim()) payload.cdk_codes = form.cdk_codes;
      await fetcher("/api/prizes", { method: "POST", body: JSON.stringify(payload) });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title="新增奖品" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block">
          <span className="mc-title text-xs text-mc-text">名称</span>
          <input className="mc-input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mc-title text-xs text-mc-text">类型</span>
            <select className="mc-input mt-1" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as PrizeType })}>
              {(Object.keys(PRIZE_TYPE_LABEL) as PrizeType[]).map((t) => <option key={t} value={t}>{PRIZE_TYPE_LABEL[t]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mc-title text-xs text-mc-text">类别</span>
            <select className="mc-input mt-1" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as PrizeCategory })}>
              {(Object.keys(PRIZE_CATEGORY_LABEL) as PrizeCategory[]).map((c) => <option key={c} value={c}>{PRIZE_CATEGORY_LABEL[c]}</option>)}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="mc-title text-xs text-mc-text">总数量</span>
          <input type="number" min={1} className="mc-input mt-1" value={form.total_quantity} onChange={(e) => setForm({ ...form, total_quantity: Number(e.target.value) })} />
        </label>
        <label className="block">
          <span className="mc-title text-xs text-mc-text">赞助方</span>
          <input className="mc-input mt-1" value={form.sponsor} onChange={(e) => setForm({ ...form, sponsor: e.target.value })} />
        </label>
        <label className="block">
          <span className="mc-title text-xs text-mc-text">图片 URL（可选）</span>
          <input className="mc-input mt-1" value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} />
        </label>
        <label className="block">
          <span className="mc-title text-xs text-mc-text">CDK 兑换码（可选，多个用换行分隔）</span>
          <textarea className="mc-input mt-1 min-h-[80px]" value={form.cdk_codes} onChange={(e) => setForm({ ...form, cdk_codes: e.target.value })} />
        </label>
        {error && <p className="text-xs text-mc-red">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={submitting} className="mc-btn text-xs">{submitting ? "创建中" : "确认新增"}</button>
          <button type="button" onClick={onClose} className="mc-btn mc-btn-stone text-xs">取消</button>
        </div>
      </form>
    </Modal>
  );
}
