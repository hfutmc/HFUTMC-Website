"use client";

import { useBulkDelete } from "./bulk-delete";

import { useEffect, useState, useCallback } from "react";
import { fetcher, getAvatarUrl, PIXEL_IMAGE } from "@/lib";
import { ROLE_LABEL } from "@/types";
import type { Member, MemberListResp, Role } from "@/types";
import { mcConfirm } from "@/lib/mc-modal-global";
import { Avatar } from "@/components/avatar";
import { TagBadge } from "@/components/tag-badge";
import { CloseOutlined } from "@ant-design/icons";

const EMPTY_FORM = {
  littleskin_id: "",
  password: "",
  minecraft_username: "",
  qq_number: "",
  school: "",
  bio: "",
  tags: [] as string[],
  role: "user" as Role,
};

/** 后台：成员管理 tab（增删改成员 + 编辑时勾选身份组标签） */
export function MemberTab({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const [items, setItems] = useState<Member[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // 搜索
  const [keyword, setKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");

  // 模态框
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editId, setEditId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // 后台可维护的身份组标签（+颜色，仅用于编辑成员时勾选）
  const [allTags, setAllTags] = useState<string[]>([]);
  const [allColors, setAllColors] = useState<Record<string, string>>({});

  const loadTags = useCallback(async () => {
    try {
      const d = await fetcher<{ tags: string[]; colors: Record<string, string> }>("/api/settings/member-tags");
      if (d.tags?.length) setAllTags(d.tags);
      if (d.colors) setAllColors(d.colors);
    } catch { /* 拉取失败则用默认标签 */ }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
      if (keyword) params.set("keyword", keyword);
      const data = await fetcher<MemberListResp>(`/api/members?${params.toString()}`);
      setItems(data.items || []);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, keyword]);

  const bulk = useBulkDelete("members", load);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
      void loadTags();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, loadTags]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setEditId(null);
    setModalMode("create");
    setModalOpen(true);
    setError("");
  }

  function openEdit(m: Member) {
    setForm({
      littleskin_id: m.littleskin_id,
      password: "",
      minecraft_username: m.minecraft_username,
      qq_number: m.qq_number,
      school: m.school,
      bio: m.bio,
      tags: m.tags || [],
      role: m.role,
    });
    setEditId(m.user_id);
    setModalMode("edit");
    setModalOpen(true);
    setError("");
  }

  async function onSave() {
    setError("");
    if (!form.littleskin_id.trim()) {
      setError("LittleSkin 角色名不能为空");
      return;
    }
    if (modalMode === "create" && form.password.length < 6) {
      setError("密码至少 6 位");
      return;
    }

    setSaving(true);
    try {
      if (modalMode === "create") {
        await fetcher("/api/members", {
          method: "POST",
          body: JSON.stringify(form),
        });
      } else if (editId !== null) {
        // 编辑模式下，tags/字段走 PUT；password 为空则不改
        await fetcher(`/api/members/${editId}`, {
          method: "PUT",
          body: JSON.stringify({
            minecraft_username: form.minecraft_username,
            qq_number: form.qq_number,
            school: form.school,
            bio: form.bio,
            tags: form.tags,
          }),
        });
        // 注：role 修改需管理员接口，当前 PUT 不改 role；如需改 role 走专用接口（后续阶段）
      }
      setModalOpen(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(m: Member) {
    if (!(await mcConfirm(`确认删除成员「${m.littleskin_id}」？此操作不可恢复。`))) return;
    setError("");
    try {
      await fetcher(`/api/members/${m.user_id}`, { method: "DELETE" });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  function toggleTag(t: string) {
    setForm((f) => ({
      ...f,
      tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t],
    }));
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      {/* 标题 + 工具栏：搜索 / 新增成员 */}
      <div className="mc-panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={PIXEL_IMAGE.COMMAND_BLOCK}
              alt="logo"
              className="mc-avatar h-16 w-16"
            />
            <div>
              <h3 className="mc-title text-base text-mc-text">成员管理</h3>
              <p className="text-xs text-mc-text-light">增删改成员（仅管理员）</p>
            </div>
          </div>

          {/* 右侧工具区 */}
          <div className="flex flex-wrap items-center gap-2">
            {/* 搜索成员 */}
            <input
              className="mc-input w-44 text-xs"
              placeholder="搜索 LittleSkin 角色名 / 原版 ID / QQ"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { setKeyword(searchInput.trim()); setPage(1); }
              }}
            />
            <button
              onClick={() => { setKeyword(searchInput.trim()); setPage(1); }}
              className="mc-btn mc-btn-stone text-xs"
              title="搜索成员"
            >
              搜索
            </button>
            {keyword && (
              <button
                onClick={() => { setKeyword(""); setSearchInput(""); setPage(1); }}
                className="mc-btn mc-btn-stone text-xs"
                title="清除搜索"
              >
                <CloseOutlined /> {keyword}
              </button>
            )}

            {/* 新增成员 */}
            <button onClick={openCreate} className="mc-btn text-xs">+ 新增成员</button>
          </div>
        </div>
      </div>

      {error && (
        <div className="mc-panel mb-4 p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>
          {error}
        </div>
      )}

      {isSuperAdmin && bulk.toolbar(items.filter(item => item.role === "user").map(item => item.user_id))}
      {/* 列表表格 */}
      <div className="mc-panel overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead style={{ background: "var(--mc-green-dark)" }}>
            <tr className="text-white">
              <th className="mc-title p-3 text-[0.8rem]">ID</th>
              <th className="mc-title p-3 text-[0.8rem]">头像</th>
              <th className="mc-title p-3 text-[0.8rem]">LittleSkin 角色名</th>
              <th className="mc-title p-3 text-[0.8rem]">正版 ID</th>
              <th className="mc-title p-3 text-[0.8rem]">QQ</th>
              <th className="mc-title p-3 text-[0.8rem]">学校</th>
              <th className="mc-title p-3 text-[0.8rem]">角色</th>
              <th className="mc-title p-3 text-[0.8rem]">标签</th>
              <th className="mc-title p-3 text-[0.8rem]">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="p-6 text-center text-mc-text-light">加载中...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={9} className="p-6 text-center text-mc-text-light">暂无数据</td></tr>
            ) : (
              items.map((m) => (
                <tr key={m.user_id} className="border-t-2 border-mc-text/20">
                  <td className="p-3 text-mc-text-light">{isSuperAdmin && m.role === "user" && bulk.select(m.user_id, m.littleskin_id)} {m.user_id}</td>
                  <td className="p-3">
                    <Avatar src={m.avatar_url || getAvatarUrl(m.littleskin_id || m.minecraft_username, 64)} name={m.littleskin_id} size={40} />
                  </td>
                  <td className="p-3 text-mc-text">{m.littleskin_id}</td>
                  <td className="p-3 text-mc-text-light">{m.minecraft_username || "—"}</td>
                  <td className="p-3 text-mc-text-light">{m.qq_number || "—"}</td>
                  <td className="p-3 text-mc-text-light">{m.school || "—"}</td>
                  <td className="p-3">
                    <span
                      className="mc-tag text-xs"
                      style={{
                        backgroundColor:
                          m.role === "super_admin" ? "var(--mc-gold)" :
                          m.role === "admin" || m.role === "web_dev" ? "var(--mc-cyan)" :
                          "var(--mc-green-dark)",
                        color: m.role === "super_admin" ? "var(--mc-text)" : "#fff",
                      }}
                    >
                      {ROLE_LABEL[m.role]}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex max-w-[200px] flex-wrap gap-1">
                      {m.tags.slice(0, 3).map((t) => (
                        <TagBadge key={t} tag={t} color={allColors[t]} />
                      ))}
                      {m.tags.length > 3 && <span className="text-xs text-mc-text-light">+{m.tags.length - 3}</span>}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex gap-1">
                      <button onClick={() => openEdit(m)} className="mc-btn mc-btn-stone px-2 py-1 text-xs">编辑</button>
                      <button onClick={() => onDelete(m)} className="mc-btn px-2 py-1 text-xs" style={{ backgroundColor: "var(--mc-red)" }}>删除</button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 分页 */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="mc-btn mc-btn-stone text-xs">上一页</button>
          <span className="mc-title text-xs text-mc-text">{page} / {totalPages}</span>
          <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="mc-btn mc-btn-stone text-xs">下一页</button>
        </div>
      )}

      {/* 新增/编辑模态框 */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.5)" }}
          onClick={() => setModalOpen(false)}
        >
          <div
            className="mc-panel max-h-[90vh] w-full max-w-lg overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="mc-title text-base text-mc-text">
                {modalMode === "create" ? "新增成员" : "编辑成员"}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-mc-text-light hover:text-mc-red"><CloseOutlined /></button>
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="mc-title text-xs text-mc-text">LittleSkin 角色名</span>
                <input
                  className="mc-input mt-1"
                  value={form.littleskin_id}
                  onChange={(e) => setForm({ ...form, littleskin_id: e.target.value })}
                  disabled={modalMode === "edit"}
                />
              </label>

              {modalMode === "create" && (
                <label className="block">
                  <span className="mc-title text-xs text-mc-text">密码（≥6位）</span>
                  <input
                    type="password"
                    className="mc-input mt-1"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                </label>
              )}

              <label className="block">
                <span className="mc-title text-xs text-mc-text">正版 ID</span>
                <input
                  className="mc-input mt-1"
                  value={form.minecraft_username}
                  onChange={(e) => setForm({ ...form, minecraft_username: e.target.value })}
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">QQ 号</span>
                <input
                  className="mc-input mt-1"
                  value={form.qq_number}
                  onChange={(e) => setForm({ ...form, qq_number: e.target.value })}
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">学校</span>
                <input
                  className="mc-input mt-1"
                  value={form.school}
                  onChange={(e) => setForm({ ...form, school: e.target.value })}
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">自我介绍</span>
                <textarea
                  className="mc-input mt-1 min-h-[60px]"
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                />
              </label>

              <div>
                <span className="mc-title text-xs text-mc-text">身份组标签</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {allTags.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTag(t)}
                      className="identity-tag-option"
                      data-selected={form.tags.includes(t) ? "true" : undefined}
                      aria-pressed={form.tags.includes(t)}
                    >
                      <TagBadge tag={t} color={allColors[t]} />
                    </button>
                  ))}
                </div>
              </div>

              {modalMode === "create" && (
                <label className="block">
                  <span className="mc-title text-xs text-mc-text">角色</span>
                  <select
                    className="mc-input mt-1"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                  >
                    <option value="user">成员</option>
                    <option value="admin">管理员</option>
                    <option value="super_admin">超管</option>
                    <option value="web_dev">开发者</option>
                  </select>
                </label>
              )}

              {error && (
                <div className="p-2 text-xs text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>{error}</div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setModalOpen(false)} className="mc-btn mc-btn-stone text-xs">取消</button>
                <button onClick={onSave} disabled={saving} className="mc-btn text-xs">
                  {saving ? "保存中" : "保存"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
