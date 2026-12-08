"use client";

import { useBulkDelete } from "./bulk-delete";

// 合影轮播管理：编辑每张照片的文字说明、新增/删除照片
import { useCallback, useEffect, useState } from "react";
import { fetcher } from "@/lib";

interface GalleryItem {
  id: number;
  image_url: string;
  caption: string;
  sort_order: number;
  is_pinned?: number;
}

interface GalleryResp {
  items: GalleryItem[];
}

export function GalleryTab() {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  // 新增表单
  const [newUrl, setNewUrl] = useState("");
  const [newCaption, setNewCaption] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const data = await fetcher<GalleryResp>("/api/gallery");
      setItems(data.items || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const bulk = useBulkDelete("gallery", load);

  async function saveCaption(item: GalleryItem, caption: string) {
    setErr("");
    setMsg("");
    try {
      await fetcher("/api/gallery", {
        method: "PUT",
        body: JSON.stringify({ id: item.id, caption }),
      });
      setItems((list) => list.map((x) => (x.id === item.id ? { ...x, caption } : x)));
      setMsg(`已保存「${item.image_url.split("/").pop()}」的说明`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存失败");
    }
  }

  async function addPhoto() {
    const url = newUrl.trim();
    if (!url) {
      setErr("请填写图片地址");
      return;
    }
    setErr("");
    setMsg("");
    try {
      await fetcher("/api/gallery", {
        method: "POST",
        body: JSON.stringify({ image_url: url, caption: newCaption.trim() }),
      });
      setNewUrl("");
      setNewCaption("");
      setMsg("已新增照片");
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "新增失败");
    }
  }

  async function removePhoto(id: number) {
    if (!confirm("确定删除这张合影吗？（不会删除文件本身）")) return;
    setErr("");
    setMsg("");
    try {
      await fetcher(`/api/gallery?id=${id}`, { method: "DELETE" });
      setItems((list) => list.filter((x) => x.id !== id));
      setMsg("已删除");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "删除失败");
    }
  }

  // 固定/取消固定为常驻背景（同一时刻仅一张）
  async function togglePin(item: GalleryItem) {
    setErr("");
    setMsg("");
    try {
      await fetcher("/api/gallery", {
        method: "PUT",
        body: JSON.stringify({ id: item.id, is_pinned: item.is_pinned ? false : true }),
      });
      load();
      setMsg(item.is_pinned ? "已取消固定" : "已固定为常驻背景（不再轮播）");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "操作失败");
    }
  }

  return (
    <div className="space-y-4">
      {/* 新增 */}
      <div className="mc-panel p-4">
        <div className="mc-title mb-3 text-sm text-mc-text">新增照片</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            className="mc-input sm:col-span-2"
            placeholder="图片地址，如 /imgs/合影轮播图/xxx.png（放入 public/imgs/ 或填 R2 链接）"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
          />
          <input
            className="mc-input"
            placeholder="文字说明（可先留空）"
            value={newCaption}
            onChange={(e) => setNewCaption(e.target.value)}
          />
        </div>
        <button onClick={addPhoto} className="mc-btn mt-3 text-xs">＋ 添加</button>
      </div>

      {msg && <p className="text-xs text-mc-green">{msg}</p>}
      {err && <p className="text-xs text-mc-red">{err}</p>}

      {/* 列表 */}
      <div className="mc-panel p-4">
        <div className="mc-title mb-3 text-sm text-mc-text">
          已启用照片（{items.length}）
        </div>
        {bulk.toolbar(items.map(item => item.id))}
        {loading ? (
          <p className="text-xs text-mc-text-light">加载中…</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-mc-text-light">暂无照片</p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.id} className="flex items-start gap-3 border-b border-mc-text/20 pb-3 last:border-0">
                {bulk.select(item.id, item.caption || `#${item.id}`)}
                {/* 缩略图 */}
                <img
                  src={item.image_url}
                  alt=""
                  className="h-16 w-24 shrink-0 border-2 border-mc-text bg-mc-stone object-cover"
                />
                <div className="flex-1">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="mc-tag mc-tag-stone text-xs">#{item.id}</span>
                    {item.is_pinned === 1 && (
                      <span className="mc-tag text-xs" style={{ backgroundColor: "var(--mc-gold)", color: "var(--mc-text)" }}>
                        📌 已固定
                      </span>
                    )}
                    <span className="truncate text-xs text-mc-text-light">{item.image_url}</span>
                  </div>
                  <EditableCaption
                    value={item.caption}
                    onSave={(v) => saveCaption(item, v)}
                  />
                </div>
                <div className="flex shrink-0 flex-col gap-1.5">
                  <button
                    onClick={() => togglePin(item)}
                    className="mc-btn text-xs px-2 py-1"
                    style={item.is_pinned === 1 ? { backgroundColor: "var(--mc-gold)", color: "var(--mc-text)" } : {}}
                    title={item.is_pinned === 1 ? "取消固定（恢复轮播）" : "固定为常驻背景（不再轮播）"}
                  >
                    {item.is_pinned === 1 ? "取消固定" : "固定"}
                  </button>
                  <button
                    onClick={() => removePhoto(item.id)}
                    className="mc-btn mc-btn-stone text-xs"
                    title="删除"
                  >
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-mc-text-light">
        提示：轮播图按添加顺序展示；把图片放入 public/imgs/合影轮播图/ 文件夹后重启服务会自动加入列表。
      </p>
    </div>
  );
}

// 内联编辑说明文字：失焦或按 Enter 保存
function EditableCaption({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);

  useEffect(() => {
    setText(value);
  }, [value]);

  return (
    <div className="flex items-center gap-2">
      <input
        className="mc-input text-xs"
        placeholder="点击输入照片说明…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onSave(text.trim());
        }}
        onBlur={() => {
          if (text.trim() !== value) onSave(text.trim());
        }}
      />
    </div>
  );
}
