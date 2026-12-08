"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { fetcher, getAvatarUrl } from "@/lib";
import { ALL_TAGS, ROLE_LABEL } from "@/types";
import type { Member, MemberListResp, MedalItem } from "@/types";
import dynamic from "next/dynamic";
import { TagBadge } from "@/components/tag-badge";
import { Avatar } from "@/components/avatar";
import { MedalIcon } from "@/components/medal-icon";
import { TrophyOutlined } from "@ant-design/icons";

// 勋章/头像大图预览模态框：点击打开时才加载对应 chunk（不进入列表页首屏 JS）
const MedalPreviewModal = dynamic(() => import("@/components/medal-preview-modal").then((m) => m.MedalPreviewModal), { ssr: false });
const AvatarPreviewModal = dynamic(() => import("@/components/avatar-preview-modal").then((m) => m.AvatarPreviewModal), { ssr: false });

// 勋章墙默认展示顺序：佩戴的在前，其余补足 5 个
function displayMedals(m: Member): MedalItem[] {
  // API 历史数据可能包含重复授予记录；按 key 去重，避免 React 重复 key 导致勋章重复渲染/预览错位。
  const medals = Array.from(new Map((m.medals || []).map((medal) => [medal.key, medal])).values());
  const equipped = Array.from(new Set(m.equipped_medals || [])).filter((key) => medals.some((medal) => medal.key === key));
  const rest = medals.filter((x) => !equipped.includes(x.key));
  return [...equipped.map((k) => medals.find((x) => x.key === k)!), ...rest].slice(0, 5);
}

export default function MembersPage() {
  const [items, setItems] = useState<Member[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [allTags, setAllTags] = useState<string[]>([...ALL_TAGS]);

  // 筛选
  const [tag, setTag] = useState("");
  // keyword 是输入框内容；appliedKeyword 才是真正参与请求的搜索词，
  // 避免每敲一个字就发一次 /api/members 请求（该接口要跑 3 条聚合查询）
  const [keyword, setKeyword] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("");
  // 请求序号：只采纳最后一次请求的结果，防止快速切换筛选时旧响应覆盖新数据
  const reqSeq = useRef(0);
  // 当前点击的勋章预览（medalKey + 名称），非空时弹出模态框
  const [preview, setPreview] = useState<{ key: string; title: string } | null>(null);
  // 当前点击的头像大图预览（src + 玩家名），非空时弹出模态框
  const [avatarPreview, setAvatarPreview] = useState<{ src: string; name: string } | null>(null);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("page_size", String(pageSize));
      if (tag) params.set("tag", tag);
      if (appliedKeyword) params.set("keyword", appliedKeyword);

      const data = await fetcher<MemberListResp>(`/api/members?${params.toString()}`, { cache: "no-store" });
      if (seq !== reqSeq.current) return; // 已有更新的请求，丢弃本次结果
      setItems(data.items || []);
      setTotal(data.total);
    } catch (err) {
      if (seq !== reqSeq.current) return;
      setError(err instanceof Error ? err.message : "加载失败");
      setItems([]);
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, [page, pageSize, tag, appliedKeyword]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetcher<{ tags: string[] }>("/api/settings/member-tags", { cache: "no-store" })
        .then((data) => setAllTags(data.tags?.length ? data.tags : [...ALL_TAGS]))
        .catch(() => {});
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    const next = keyword.trim();
    // 条件未变化时（例如重复点击"搜索"）直接刷新，避免 setState 不触发 effect
    if (page === 1 && next === appliedKeyword) {
      void load();
      return;
    }
    setPage(1);
    setAppliedKeyword(next);
  }

  function resetFilter() {
    setKeyword("");
    setAppliedKeyword("");
    setTag("");
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      {/* 标题区 */}
      <div className="mc-panel mb-6 p-6">
        <div className="flex items-center gap-4">
          <Avatar
            src={getAvatarUrl("Steve", 64)}
            name="Steve"
            size={56}
          />
          <div>
            <h1 className="mc-title text-xl text-mc-text">成员列表</h1>
            <p className="mt-1 text-xs text-mc-text-light">
              HFUT Minecraft 社区成员，共 {total} 人
            </p>
          </div>
        </div>
      </div>

      {/* 筛选区 */}
      <div className="mc-panel mb-6 p-4">
        <form onSubmit={onSearch} className="space-y-3">
          {/* 标签筛选 */}
          <div>
            <div className="mc-title mb-2 text-xs text-mc-text">按标签筛选</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => { setTag(""); setPage(1); }}
                className="mc-tag transition-all"
                style={
                  tag === ""
                    ? { backgroundColor: "var(--mc-gold)", color: "var(--mc-text)", fontWeight: "bold" }
                    : {}
                }
              >
                全部
              </button>
              {allTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => { setTag(tag === t ? "" : t); setPage(1); }}
                  className="mc-tag transition-all"
                  style={
                    tag === t
                      ? { backgroundColor: "var(--mc-gold)", color: "var(--mc-text)", fontWeight: "bold", transform: "scale(1.05)" }
                      : {}
                  }
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* 关键词搜索 */}
          <div className="flex gap-2">
            <input
              className="mc-input"
              placeholder="搜索 LittleSkin 角色名 / 正版 ID / QQ号"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <button type="submit" className="mc-btn whitespace-nowrap">搜索</button>
            <button type="button" onClick={resetFilter} className="mc-btn mc-btn-stone whitespace-nowrap">
              重置
            </button>
          </div>
        </form>
      </div>

      {/* 错误提示 */}
      {error && (
        <div className="mc-panel mb-4 p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>
          {error}
        </div>
      )}

      {/* 列表 */}
      {loading ? (
        <div className="mc-panel p-8 text-center">
          <span className="mc-title text-sm text-mc-text">
            加载中<span className="mc-loading-dot">.</span><span className="mc-loading-dot" style={{ animationDelay: "0.2s" }}>.</span><span className="mc-loading-dot" style={{ animationDelay: "0.4s" }}>.</span>
          </span>
        </div>
      ) : items.length === 0 ? (
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">
          暂无成员数据
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((m) => (
            <Link key={m.user_id} href={`/members/${encodeURIComponent(m.littleskin_id)}`} className="mc-card block p-4">
              {/* items-start：防止左侧头像按钮被 flex 拉伸导致头像垂直居中，保证贴左上角 */}
              <div className="flex items-start gap-4">
                {/* 左：头像（点击大图预览） */}
                <button
                  type="button"
                  className="flex-none cursor-pointer"
                  title="查看大头像"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setAvatarPreview({
                      src: m.avatar_url || getAvatarUrl(m.littleskin_id || m.minecraft_username, 128),
                      name: m.littleskin_id,
                    });
                  }}
                >
                  <Avatar
                    src={m.avatar_url || getAvatarUrl(m.littleskin_id || m.minecraft_username, 128)}
                    name={m.littleskin_id}
                    size={80}
                    className="block"
                  />
                </button>
                {/* 右：信息 */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="mc-title truncate text-sm text-mc-text">
                      {m.minecraft_username || m.littleskin_id}
                    </span>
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
                  </div>

                  <dl className="mt-2 space-y-1 text-xs text-mc-text-light">
                    <div className="flex gap-1">
                      <dt className="font-bold text-mc-text">LittleSkin 角色名:</dt>
                      <dd className="truncate">{m.littleskin_id || "—"}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt className="font-bold text-mc-text">正版 ID:</dt>
                      <dd className="truncate">{m.minecraft_username || "—"}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt className="font-bold text-mc-text">QQ:</dt>
                      <dd className="truncate">{m.qq_number || "—"}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt className="font-bold text-mc-text">学校:</dt>
                      <dd className="truncate">{m.school || "—"}</dd>
                    </div>
                  </dl>

                  {m.bio && (
                    <p className="mt-2 line-clamp-2 text-xs text-mc-text-light">{m.bio}</p>
                  )}

                  {/* 标签 */}
                  {m.tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {m.tags.map((t) => (
                        <TagBadge key={t} tag={t} />
                      ))}
                    </div>
                  )}

                  {/* 活动记录 + 获奖勋章（默认 5 枚，更多点击进入详情页查看） */}
                  {((m.event_count ?? 0) > 0 || (m.medals?.length ?? 0) > 0) && (
                    <div className="mt-2 border-t border-mc-text/15 pt-2">
                      <div className="mb-1 flex items-center justify-between text-base text-mc-text">
                        <span><TrophyOutlined /> 参与 {(m.event_count ?? 0)} 个活动</span>
                        {(m.medals?.length ?? 0) > 0 && (
                          <span className="font-bold">{m.medals!.length} 枚勋章 · 点我查看全部</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {displayMedals(m).map((med) => (
                          <button
                            key={med.key}
                            type="button"
                            title={med.label}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setPreview({ key: med.key, title: med.label });
                            }}
                            className="transition-transform hover:scale-110 active:scale-95"
                          >
                            <MedalIcon medalKey={med.key} title={med.label} size={30} />
                          </button>
                        ))}
                        {(m.medals?.length ?? 0) > 5 && (
                          <span className="mc-title text-xs text-mc-text">+{(m.medals?.length ?? 0) - 5}</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* 分页 */}
      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="mc-btn text-xs disabled:opacity-40"
          >
            上一页
          </button>
          <span className="mc-title text-xs text-mc-text">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="mc-btn text-xs disabled:opacity-40"
          >
            下一页
          </button>
        </div>
      )}

      {/* 勋章预览模态框 */}
      {preview && (
        <MedalPreviewModal
          medalKey={preview.key}
          title={preview.title}
          onClose={() => setPreview(null)}
        />
      )}

      {/* 头像大图预览（列表页仅预览） */}
      {avatarPreview && (
        <AvatarPreviewModal
          src={avatarPreview.src}
          name={avatarPreview.name}
          onClose={() => setAvatarPreview(null)}
        />
      )}
    </div>
  );
}
