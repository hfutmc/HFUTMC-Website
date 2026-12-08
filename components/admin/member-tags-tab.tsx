"use client";

import { useCallback, useEffect, useState } from "react";
import { fetcher } from "@/lib";
import { mcConfirm } from "@/lib/mc-modal-global";
import { TagBadge } from "@/components/tag-badge";

// 新增标签时可选的内置颜色（像素风）
const PICK_COLORS = [
  "var(--mc-green-dark)", "var(--mc-green)", "var(--mc-blue)", "var(--mc-cyan)",
  "var(--mc-red)", "var(--mc-gold)", "var(--mc-dirt)", "var(--mc-stone)",
  "#8e44ad", "#e67e22", "#16a085", "#2c3e50",
];

interface TagResp {
  tags: string[];
  colors: Record<string, string>;
}

/** 后台：成员标签管理（新增 / 删除 / 修改颜色） */
export function MemberTagsTab() {
  const [tags, setTags] = useState<string[]>([]);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [newTag, setNewTag] = useState("");
  const [newTagColor, setNewTagColor] = useState(PICK_COLORS[0]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      // no-store：标签增删改后需要立刻看到最新结果，不受 60s 缓存影响
      const d = await fetcher<TagResp>("/api/settings/member-tags", { cache: "no-store" });
      if (d.tags?.length) setTags(d.tags);
      if (d.colors) setColors(d.colors);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载标签失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addTag() {
    const tag = newTag.trim();
    if (!tag) { setErr("请输入标签名"); return; }
    setErr("");
    setMsg("");
    try {
      const d = await fetcher<TagResp>("/api/settings/member-tags", {
        method: "POST",
        body: JSON.stringify({ tag, color: newTagColor }),
      });
      setTags(d.tags || tags);
      setColors(d.colors || colors);
      setNewTag("");
      setMsg(`已新增标签「${tag}」`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "新增标签失败");
    }
  }

  async function removeTag(tag: string) {
    if (!(await mcConfirm(`确定删除标签「${tag}」？已有成员身上的该标签会保留，但不再出现在可选列表。`))) return;
    setErr("");
    setMsg("");
    try {
      const d = await fetcher<TagResp>(`/api/settings/member-tags?tag=${encodeURIComponent(tag)}`, {
        method: "DELETE",
      });
      setTags(d.tags || tags);
      setColors(d.colors || colors);
      setMsg(`已删除标签「${tag}」`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "删除标签失败");
    }
  }

  // 修改标签颜色（即改即存）
  async function changeColor(tag: string, color: string) {
    setColors((c) => ({ ...c, [tag]: color }));
    try {
      const d = await fetcher<TagResp>("/api/settings/member-tags", {
        method: "PUT",
        body: JSON.stringify({ tag, color }),
      });
      if (d.colors) setColors(d.colors);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "修改颜色失败");
    }
  }

  return (
    <div className="space-y-4">
      {/* 新增标签 */}
      <div className="mc-panel p-5">
        <h3 className="mc-title mb-3 text-sm text-mc-text">新增标签</h3>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="mc-input w-40 text-xs"
            placeholder="输入新标签名，如 建筑师"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") addTag(); }}
            maxLength={12}
          />
          <input
            type="color"
            value={normalizeHex(newTagColor)}
            onChange={(e) => setNewTagColor(e.target.value)}
            className="h-6 w-6 cursor-pointer border border-mc-text/40 bg-transparent p-0"
            title="选择新标签颜色"
          />
          <button onClick={addTag} className="mc-btn text-xs">+ 新增标签</button>
          <span className="text-xs text-mc-text-light">
            支持最多 12 字；新增后即可在「成员管理 → 编辑成员」中选用。
          </span>
        </div>
        {msg && <p className="mt-2 text-xs text-mc-green">{msg}</p>}
        {err && <p className="mt-2 text-xs text-mc-red">{err}</p>}
      </div>

      {/* 标签列表 + 颜色管理 */}
      <div className="mc-panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="mc-title text-sm text-mc-text">
            标签库（{tags.length}）
          </h3>
          {loading && <span className="text-xs text-mc-text-light">加载中…</span>}
        </div>
        <p className="mb-3 text-xs text-mc-text-light">
          点击色块修改颜色（即改即存）；点击「×」删除标签。
        </p>
        {tags.length === 0 && !loading ? (
          <p className="text-xs text-mc-text-light">暂无标签</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <div key={t} className="flex items-center gap-1.5 border border-mc-text/20 px-2 py-1">
                <TagBadge tag={t} color={colors[t]} />
                <input
                  type="color"
                  value={normalizeHex(colors[t])}
                  onChange={(e) => changeColor(t, e.target.value)}
                  className="h-5 w-5 cursor-pointer border border-mc-text/40 bg-transparent p-0"
                  title={`修改「${t}」的颜色`}
                />
                <button
                  onClick={() => removeTag(t)}
                  className="flex h-6 w-6 items-center justify-center text-base leading-none text-mc-text-light transition-colors hover:text-mc-red"
                  title={`删除标签「${t}」`}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// 把 CSS 变量/hex 统一转为 color input 可用的 hex（变量时回退默认）
function normalizeHex(color: string | undefined): string {
  if (!color) return "#7f8c8d";
  if (color.startsWith("#") && color.length >= 7) return color.slice(0, 7);
  // CSS 变量（var(--mc-xx)）无法用于 color input，映射为默认色
  const map: Record<string, string> = {
    "var(--mc-green-dark)": "#3e7b3e",
    "var(--mc-green)": "#55c655",
    "var(--mc-blue)": "#3d7bd9",
    "var(--mc-cyan)": "#4aa3b8",
    "var(--mc-red)": "#d4382c",
    "var(--mc-gold)": "#e6b800",
    "var(--mc-dirt)": "#8d6e63",
    "var(--mc-stone)": "#7f8c8d",
  };
  return map[color] || "#7f8c8d";
}
