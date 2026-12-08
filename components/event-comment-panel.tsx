"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { DeleteOutlined, GoldOutlined } from "@ant-design/icons";
import Link from "next/link";
import { fetcher, useAuth } from "@/lib";
import { PlayerChip } from "@/components/player-chip";
import { MentionEditor } from "@/components/mention-editor";
import { MentionText } from "@/components/mention-text";
import { getMemberNames } from "@/lib/members";
import { formatBeijingTime } from "@/lib/time-format";
import { mcConfirm } from "@/lib/mc-modal-global";
import type { CommentItem } from "@/types";

/**
 * 活动评论区：只有登录且报名该活动的玩家可以评论（不受活动结束与否限制）
 * - 顶层评论 + 回复（回复只挂载在顶层评论下）
 * - 发布人用玩家资料组件（头像+名字，点击跳转资料页）
 * - 发布时间为北京时间
 * - 评论内容与输入框均支持 @玩家名 提及
 */
export function CommentPanel({ eventId, registered, compact = false, registerHref }: { eventId: number; registered: boolean | null; compact?: boolean; registerHref?: string }) {
  const { user } = useAuth();
  // 管理员豁免报名限制（与后端 POST 校验一致：admin / super_admin 无需报名也能评论）
  const isAdmin = !!user && (user.role === "admin" || user.role === "super_admin");
  const canComment = !!user && (registered === true || isAdmin);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState("");
  // 正在回复的顶层评论（null = 不回复）
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [replyText, setReplyText] = useState("");
  // 注册成员名单（渲染 @提及）
  const [memberNames, setMemberNames] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      // cache: "no-store" 绕过 fetcher 的 60s 内存缓存，确保删除/发表后能拉到最新评论
      const d = await fetcher<{ items: CommentItem[]; total: number }>(
        `/api/events/${eventId}/comments`,
        { cache: "no-store" },
      );
      setComments(d.items || []);
    } catch {}
  }, [eventId]);

  useEffect(() => { load(); }, [load]);

  // 加载成员名单（评论内容 @提及 渲染；全局共享缓存，只请求一次）
  useEffect(() => {
    getMemberNames().then(setMemberNames);
  }, []);

  async function submit(text: string, parentId = 0) {
    if (!user) { return; }
    if (!text.trim()) return;
    setSubmitting(true);
    setMsg("");
    try {
      const d = await fetcher<CommentItem & { message?: string }>(`/api/events/${eventId}/comments`, {
        method: "POST", body: JSON.stringify({ content: text.trim(), parent_id: parentId }),
      });
      if (parentId === 0) setCommentText(""); else { setReplyText(""); setReplyTo(null); }
      setMsg(d.message || "评论已发表");
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "发表失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleLike(c: CommentItem) {
    if (!user) { return; }
    try {
      const d = await fetcher<{ liked: boolean; likes: number }>(`/api/comments/${c.id}/like`, { method: "POST" });
      setComments((prev) => prev.map((top) => {
        const upd = (x: CommentItem) => (x.id === c.id ? { ...x, likes: d.likes, liked: d.liked } : x);
        return top.id === c.id ? upd(top) : { ...top, replies: (top.replies || []).map(upd) };
      }));
    } catch {}
  }

  // 顶层评论按点赞数降序排列：点赞最多排最左（瀑布流列序下即左上），点赞相同保持原先后顺序
  const sortedComments = useMemo(
    () => [...comments].sort((a, b) => (b.likes || 0) - (a.likes || 0)),
    [comments],
  );

  // 删除评论（作者本人或管理员；管理员可删任意评论）
  async function deleteComment(c: CommentItem) {
    const okd = await mcConfirm("确定删除这条评论吗？删除后不可恢复。");
    if (!okd) return;
    try {
      await fetcher(`/api/comments/${c.id}`, { method: "DELETE" });
      setMsg("评论已删除");
      // 本地立即移除（顶层评论或其下的回复），页面即时更新，无需等重新拉取
      setComments((prev) =>
        prev
          .filter((top) => top.id !== c.id)
          .map((top) => ({ ...top, replies: (top.replies || []).filter((r) => r.id !== c.id) })),
      );
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "删除失败");
    }
  }

  return (
    <div>
      {/* 发表评论（权限提示） */}
      {!user ? (
        <p className="mb-3 text-sm" style={{ color: "var(--mc-text-light)" }}>请先登录后评论</p>
      ) : !canComment ? (
        <p className="mb-3 text-sm" style={{ color: "#8a6d1f" }}>
          只有报名该活动的玩家才能评论
          {registerHref && (
            <Link href={registerHref} className="ml-1 underline hover:text-mc-green-dark">，去报名 →</Link>
          )}
        </p>
      ) : (
        <div className="mb-3">
          <MentionEditor
            value={commentText}
            onChange={setCommentText}
            placeholder="写下你的评论...（输入 @ 可提及玩家）"
            minHeight={compact ? 48 : 60}
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button onClick={() => submit(commentText)} disabled={submitting || !commentText.trim()} className="mc-btn text-sm">
              {submitting ? "提交中..." : "发表评论"}
            </button>
            <span className="text-sm" style={{ color: "#8a6d1f" }}>
              <GoldOutlined /> 首次评论可获得 10 粒积分 · 支持 @玩家名 提及
            </span>
            {msg && <span className={`text-sm ${msg.includes("失败") || msg.includes("只有") ? "text-mc-red" : "text-mc-green"}`}>{msg}</span>}
          </div>
        </div>
      )}

      {/* 评论列表：瀑布流布局（点赞最多在左上），每张卡片 = 一条评论 + 其回复 */}
      {comments.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--mc-text-light)" }}>暂无评论</p>
      ) : (
        <div className={compact ? "max-h-80 overflow-y-auto pr-1" : ""}>
          <div className="gap-4 sm:columns-2 xl:columns-3">
            {sortedComments.map((c) => (
              <div key={c.id} className="mc-panel mb-4 break-inside-avoid p-3" style={{ background: "var(--mc-bg-panel)" }}>
                {/* 顶层评论 */}
                <CommentRow
                  c={c}
                  memberNames={memberNames}
                  canDelete={isAdmin || user?.id === c.user_id}
                  onDelete={() => deleteComment(c)}
                  onLike={() => toggleLike(c)}
                  onReply={() => {
                    setReplyTo(replyTo?.id === c.id ? null : c);
                    setReplyText("");
                  }}
                />
                {/* 回复输入框 */}
                {replyTo?.id === c.id && canComment && (
                  <div className="mt-2 border-l-2 pl-2" style={{ borderColor: "rgba(133,173,89,0.3)" }}>
                    <MentionEditor
                      value={replyText}
                      onChange={setReplyText}
                      placeholder={`回复 @${c.user_name}...`}
                      minHeight={40}
                      className="mb-1.5"
                    />
                    <div className="flex items-center gap-2">
                      <button onClick={() => submit(replyText, c.id)} disabled={submitting || !replyText.trim()} className="mc-btn text-sm">回复</button>
                      <button onClick={() => { setReplyTo(null); setReplyText(""); }} className="mc-btn mc-btn-stone text-sm">取消</button>
                    </div>
                  </div>
                )}
                {/* 回复列表 */}
                {(c.replies || []).length > 0 && (
                  <div className="mt-2 space-y-2 border-l-2 pl-2" style={{ borderColor: "rgba(133,173,89,0.3)" }}>
                    {(c.replies || []).map((r) => (
                      <CommentRow
                        key={r.id}
                        c={r}
                        memberNames={memberNames}
                        canDelete={isAdmin || user?.id === r.user_id}
                        onDelete={() => deleteComment(r)}
                        onLike={() => toggleLike(r)}
                        onReply={() => {
                          setReplyTo(replyTo?.id === c.id ? null : c);
                          setReplyText("");
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** 单条评论行：发布人（玩家资料组件）+ 北京时间 + 内容（@提及渲染）+ 点赞/回复 + 删除（作者或管理员） */
function CommentRow({ c, memberNames, canDelete, onDelete, onLike, onReply }: {
  c: CommentItem;
  memberNames: Set<string>;
  canDelete: boolean;
  onDelete: () => void;
  onLike: () => void;
  onReply: () => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PlayerChip player={c.user_name} size={24} nameClass="text-sm" />
        <span className="flex items-center gap-2">
          <span className="text-sm" style={{ color: "#6b7a5a" }}>
            {formatBeijingTime(c.created_at)}
          </span>
          {canDelete && (
            <button
              type="button"
              title="删除这条评论"
              onClick={onDelete}
              className="text-lg leading-none transition-transform hover:scale-110"
              style={{ color: "#c0392b" }}
            >
              <DeleteOutlined />
            </button>
          )}
        </span>
      </div>
      <p className="mt-1 text-base leading-relaxed" style={{ color: "var(--mc-text)" }}>
        <MentionText text={c.content} memberNames={memberNames} size={18} />
      </p>
      <div className="mt-1 flex items-center gap-2 text-sm">
        <button type="button" onClick={onLike} className="transition-transform hover:scale-110" style={{ color: c.liked ? "#c0392b" : "#6b7a5a" }}>
          {c.liked ? "❤" : "♡"} {c.likes || 0}
        </button>
        <button type="button" onClick={onReply} className="transition-transform hover:scale-110" style={{ color: "#6b7a5a" }}>
          ↪ 回复
        </button>
      </div>
    </div>
  );
}
