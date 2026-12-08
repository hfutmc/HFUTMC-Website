"use client";

import { useBulkDelete } from "./bulk-delete";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import { fetcher } from "@/lib/fetcher";
import { mcConfirm } from "@/lib/mc-modal-global";
import { SERVER_STATUS_LABEL, SERVER_TYPE_LABEL, type ServerItem } from "@/types";
import type { ManagedStatus } from "@/lib/managed-server-status";
import { LoadingBox, Modal } from "./admin-shared";

type Form = Omit<ServerItem, "id">;
type Editor = { id: number | null; fields: Form };
const empty: Form = {
  name: "", address: "", description: "", version: "", image_url: "",
  type: "main", status: "offline", max_players: 20, online_count: 0, sort_order: 0,
};
const probeLabels: Record<ManagedStatus["result"], string> = {
  online: "在线",
  unreachable: "未收到 Java 状态响应，请检查地址、端口和 Java 服务器列表查询设置",
  unsupported: "地址未填写，或不支持公网 IPv4 检测",
  dns_error: "域名解析失败",
};
const textFields = [
  { key: "name", label: "服务器名称", length: 100 },
  { key: "address", label: "服务器地址", length: 300, placeholder: "mc.example.com:25565" },
  { key: "version", label: "展示版本", length: 100, placeholder: "1.21.x" },
  { key: "image_url", label: "封面链接", length: 2000 },
] as const;
const numberFields = [
  { key: "max_players", label: "最大人数" },
  { key: "online_count", label: "展示在线人数" },
  { key: "sort_order", label: "排序（小的在前）" },
] as const;
const message = (error: unknown) => error instanceof Error ? error.message : "操作失败，请重试";

export function ServerTab() {
  const [items, setItems] = useState<ServerItem[]>([]);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [checking, setChecking] = useState<number | null>(null);
  const [checks, setChecks] = useState<Record<number, { address: string; data: ManagedStatus }>>({});
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetcher<{ items: ServerItem[] }>("/api/servers", { cache: "no-store" });
      setItems(response.items);
    } catch (error) {
      setError(message(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function open(node?: ServerItem) {
    setFormError("");
    setEditor(node ? {
      id: node.id,
      fields: {
        name: node.name, type: node.type, status: node.status,
        address: node.address ?? "", description: node.description ?? "", version: node.version ?? "",
        image_url: node.image_url ?? "", max_players: node.max_players ?? 20,
        online_count: node.online_count ?? 0, sort_order: node.sort_order ?? 0,
      },
    } : { id: null, fields: { ...empty } });
  }

  function change<K extends keyof Form>(key: K, value: Form[K]) {
    setEditor(current => current && { ...current, fields: { ...current.fields, [key]: value } });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || saving) return;
    setSaving(true);
    setFormError("");
    try {
      const path = editor.id === null ? "/api/servers" : "/api/servers/" + editor.id;
      const saved = await fetcher<ServerItem>(path, {
        method: editor.id === null ? "POST" : "PUT",
        body: JSON.stringify(editor.fields),
      });
      setItems(current => [...current.filter(item => item.id !== saved.id), saved]);
      setEditor(null);
      setNotice(editor.id === null ? "已新增服务器" : "服务器资料已更新");
    } catch (error) {
      setFormError(message(error));
    } finally {
      setSaving(false);
    }
  }

  async function remove(node: ServerItem) {
    if (deleting !== null) return;
    setDeleting(node.id);
    setError("");
    try {
      if (!(await mcConfirm("从官网服务器列表移除「" + node.name + "」？"))) return;
      await fetcher("/api/servers/" + node.id, { method: "DELETE" });
      setItems(current => current.filter(item => item.id !== node.id));
      setNotice("服务器已移除");
    } catch (error) {
      setError(message(error));
    } finally {
      setDeleting(null);
    }
  }

  async function probe(node: ServerItem) {
    if (checking !== null) return;
    setChecking(node.id);
    setError("");
    try {
      const data = await fetcher<ManagedStatus>("/api/admin/servers/" + node.id + "/check", { method: "POST" });
      setChecks(current => ({ ...current, [node.id]: { address: node.address, data } }));
    } catch (error) {
      setError(message(error));
    } finally {
      setChecking(null);
    }
  }

  const bulk = useBulkDelete("servers", load);
  const needle = search.trim().toLowerCase();
  const visible = items.filter(item => (!type || item.type === type) &&
    (item.name + " " + (item.address ?? "")).toLowerCase().includes(needle))
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);

  return (
    <div className="grid min-w-0 gap-4">
      <header className="mc-panel flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="min-w-0">
          <h2 className="mc-title">服务器管理</h2>
          <p className="mt-1 text-sm text-mc-text-light">维护官网服务器列表，并检查 Java 版服务器能否通过公网连接。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="mc-btn mc-btn-stone" onClick={() => void load()} disabled={loading || saving || deleting !== null}><ReloadOutlined /> 刷新</button>
          <button type="button" className="mc-btn" onClick={() => open()} disabled={loading || deleting !== null}><PlusOutlined /> 新增服务器</button>
        </div>
      </header>
      <div className="mc-panel grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)]">
        <label className="grid gap-1 text-sm">搜索服务器<input className="mc-input" type="search" placeholder="名称或地址" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">分类<select className="mc-input" value={type} onChange={e => setType(e.target.value)}>
          <option value="">全部分类</option>
          {Object.entries(SERVER_TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      {error && <p className="mc-panel p-3 text-mc-red" role="alert">{error}</p>}
      {notice && <p className="text-sm text-mc-text" role="status">{notice}</p>}
      {bulk.toolbar(visible.map(item => item.id))}
      {loading ? <LoadingBox /> : (
        visible.length ? <ul className="grid gap-3 xl:grid-cols-2">
          {visible.map(node => {
            const entry = checks[node.id];
            const checked = entry && entry.address === node.address ? entry.data : null;
            return (
              <li key={node.id} className="mc-panel grid min-w-0 content-start gap-3 p-4">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {bulk.select(node.id, node.name)}
                  <h3 className="mc-title [overflow-wrap:anywhere]">{node.name}</h3>
                  <span className="mc-tag mc-tag-stone">{SERVER_TYPE_LABEL[node.type] ?? node.type}</span>
                  <span className="text-xs text-mc-text-light">展示：{SERVER_STATUS_LABEL[node.status] ?? node.status}</span>
                </div>
                <p className="text-sm text-mc-text-light [overflow-wrap:anywhere]">{node.address || "未填写地址"}{node.version ? " · " + node.version : ""}</p>
                {node.description && <p className="text-sm text-mc-text [overflow-wrap:anywhere]">{node.description}</p>}
                <div aria-live="polite" className="border-t border-mc-text/20 pt-2 text-sm [overflow-wrap:anywhere]">
                  {checking === node.id ? "正在检测…" : checked ? (
                    <>
                      <strong>{probeLabels[checked.result]}</strong>
                      {checked.online && checked.players !== undefined && (
                        <span> · {checked.players}{checked.max !== undefined ? "/" + checked.max : ""} 人在线</span>
                      )}
                      {checked.version && <span> · {checked.version}</span>}
                      <span className="mt-1 block text-xs text-mc-text-light">检测于 {new Date(checked.checkedAt).toLocaleTimeString("zh-CN")}</span>
                    </>
                  ) : "未检测"}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="mc-btn" onClick={() => void probe(node)} disabled={checking !== null || !node.address || deleting === node.id}>检测在线</button>
                  <button type="button" className="mc-btn mc-btn-stone" onClick={() => open(node)} disabled={deleting !== null || checking === node.id}><EditOutlined /> 编辑</button>
                  <button type="button" className="mc-btn mc-btn-stone" onClick={() => void remove(node)} disabled={deleting !== null || checking === node.id}><DeleteOutlined /> 删除</button>
                </div>
              </li>
            );
          })}
        </ul> : <p className="mc-panel p-4">没有匹配的服务器。</p>
      )}
      {editor && <Modal title={editor.id === null ? "新增服务器" : "编辑服务器"} onClose={() => { if (!saving) setEditor(null); }}>
        <form className="grid gap-3" onSubmit={save}>
          <div className="grid gap-3 sm:grid-cols-2">
            {textFields.map(field => <label key={field.key} className="grid min-w-0 gap-1 text-sm">{field.label}
              <input className="mc-input" maxLength={field.length} required={field.key === "name"} value={editor.fields[field.key]} placeholder={"placeholder" in field ? field.placeholder : undefined} onChange={e => change(field.key, e.target.value)} />
            </label>)}
            <label className="grid gap-1 text-sm">分类<select className="mc-input" value={editor.fields.type} onChange={e => change("type", e.target.value as Form["type"])}>
              {Object.entries(SERVER_TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label className="grid gap-1 text-sm">展示状态<select className="mc-input" value={editor.fields.status} onChange={e => change("status", e.target.value as Form["status"])}>
              {Object.entries(SERVER_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            {numberFields.map(field => <label key={field.key} className="grid min-w-0 gap-1 text-sm">{field.label}
              <input className="mc-input" type="number" min={field.key === "sort_order" ? -100000 : 0} max={100000} step={1} value={editor.fields[field.key]} onChange={e => change(field.key, Number(e.target.value))} />
            </label>)}
          </div>
          <label className="grid gap-1 text-sm">服务器说明<textarea className="mc-input" maxLength={2000} value={editor.fields.description} onChange={e => change("description", e.target.value)} /></label>
          {formError && <p role="alert" className="text-mc-red">{formError}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="mc-btn mc-btn-stone" disabled={saving} onClick={() => setEditor(null)}>取消</button>
            <button className="mc-btn" disabled={saving}>{saving ? "保存中…" : "保存"}</button>
          </div>
        </form>
      </Modal>}
    </div>
  );
}
