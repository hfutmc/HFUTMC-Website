"use client";

import { useBulkDelete } from "./bulk-delete";

import { useEffect, useState, useCallback } from "react";
import { fetcher } from "@/lib";
import { LoadingBox } from "./admin-shared";
import { mcConfirm } from "@/lib/mc-modal-global";
import { LikeOutlined } from "@ant-design/icons";

interface SubmissionItem {
  id: number; user_id: number; user_name: string; title: string;
  content: string; image_url: string; created_at: string;
}
interface CommentItem {
  id: number; event_id: number; user_id: number; user_name: string;
  content: string; likes: number; created_at: string; event_title?: string;
}
interface ModerationData {
  pending_submissions: SubmissionItem[];
  pending_comments: CommentItem[];
  approved_comments: CommentItem[];
  pending_submission_count: number;
  pending_comment_count: number;
  total_pending: number;
}

export function ModerationTab() {
  const [data, setData] = useState<ModerationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"submissions" | "comments" | "approved">("submissions");
  const [processing, setProcessing] = useState<Set<number>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await fetcher<ModerationData>("/api/admin/moderation");
      setData(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleSubmission(action: "approved" | "rejected", id: number) {
    setProcessing((p) => new Set(p).add(id));
    try {
      await fetcher(`/api/submissions/${id}`, {
        method: "PUT",
        body: JSON.stringify({ status: action, review_remark: action === "rejected" ? "管理员驳回" : "" }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setProcessing((p) => { const n = new Set(p); n.delete(id); return n; });
    }
  }

  async function handleComment(action: "approved" | "rejected", id: number) {
    setProcessing((p) => new Set(p).add(id));
    try {
      await fetcher(`/api/admin/moderation/comments/${id}`, {
        method: "PUT",
        body: JSON.stringify({ action }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setProcessing((p) => { const n = new Set(p); n.delete(id); return n; });
    }
  }

  async function handleDeleteComment(id: number) {
    if (!(await mcConfirm("确定删除这条评论？"))) return;
    setProcessing((p) => new Set(p).add(id));
    try {
      await fetcher(`/api/admin/moderation/comments/${id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    } finally {
      setProcessing((p) => { const n = new Set(p); n.delete(id); return n; });
    }
  }

  const bulk = useBulkDelete("comments", load);
  if (loading) return <LoadingBox />;

  if (!data) {
    return <div className="mc-panel p-4 text-sm text-mc-red">{error || "无数据"}</div>;
  }

  return (
    <div>
      {error && (
        <div className="mb-4 border-2 border-mc-red bg-red-50 p-3 text-xs text-mc-red">{error}</div>
      )}

      {/* Tab 切换 + 统计 */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button onClick={() => setTab("submissions")} className={`mc-btn text-xs ${tab === "submissions" ? "" : "mc-btn-stone"}`}>
          活动投稿 {data.pending_submission_count > 0 && (
            <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-mc-red px-1 text-xs text-white">{data.pending_submission_count}</span>
          )}
        </button>
        <button onClick={() => setTab("comments")} className={`mc-btn text-xs ${tab === "comments" ? "" : "mc-btn-stone"}`}>
          待审核评论 {data.pending_comment_count > 0 && (
            <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-mc-red px-1 text-xs text-white">{data.pending_comment_count}</span>
          )}
        </button>
        <button onClick={() => setTab("approved")} className={`mc-btn text-xs ${tab === "approved" ? "" : "mc-btn-stone"}`}>
          已通过评论
        </button>
        <span className="ml-auto text-xs text-mc-text-light">
          共 {data.total_pending} 条待处理
        </span>
      </div>

      {/* 投稿审核 */}
      {tab === "submissions" && (
        <div className="space-y-4">
          {data.pending_submissions.length === 0 ? (
            <div className="mc-panel p-4 text-center text-sm text-mc-text-light">暂无待审核投稿</div>
          ) : (
            data.pending_submissions.map((s) => (
              <div key={s.id} className="mc-panel p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="mc-title text-sm text-mc-text">{s.title}</h3>
                  <span className="mc-tag text-xs" style={{ background: "var(--mc-gold)", color: "var(--mc-text)" }}>待审核</span>
                </div>
                <div className="mt-1 flex gap-4 text-xs text-mc-text-light">
                  <span>投稿人：{s.user_name || `用户#${s.user_id}`}</span>
                  <span>{new Date(s.created_at).toLocaleString("zh-CN", { hour12: false })}</span>
                </div>
                <p className="mt-2 text-sm text-mc-text-light whitespace-pre-wrap">{s.content}</p>
                {s.image_url && (
                  <div className="mt-2">
                    <img src={s.image_url} alt="" className="max-h-32 border" style={{ borderColor: "var(--mc-text)" }} />
                  </div>
                )}
                <div className="mt-3 flex gap-2">
                  <button onClick={() => handleSubmission("approved", s.id)} disabled={processing.has(s.id)} className="mc-btn text-xs" style={{ background: "var(--mc-green)" }}>
                    {processing.has(s.id) ? "处理中" : "通过"}
                  </button>
                  <button onClick={() => handleSubmission("rejected", s.id)} disabled={processing.has(s.id)} className="mc-btn text-xs" style={{ background: "var(--mc-red)" }}>
                    {processing.has(s.id) ? "处理中" : "驳回"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 评论审核 */}
      {tab === "comments" && (
        <div className="space-y-3">
          {bulk.toolbar(data.pending_comments.map(item => item.id))}
          {data.pending_comments.length === 0 ? (
            <div className="mc-panel p-4 text-center text-sm text-mc-text-light">暂无待审核评论</div>
          ) : (
            data.pending_comments.map((c) => (
              <div key={c.id} className="mc-panel flex flex-col gap-2 p-4 sm:flex-row sm:items-start">
                {bulk.select(c.id, `评论 #${c.id}`)}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mc-title text-xs text-mc-text">{c.user_name || `用户#${c.user_id}`}</span>
                    <span className="mc-tag text-xs" style={{ background: "var(--mc-gold)", color: "var(--mc-text)" }}>待审核</span>
                    {c.event_title && (
                      <span className="text-xs text-mc-text-light">活动：{c.event_title}</span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-mc-text-light">{c.content}</p>
                  <span className="text-xs text-mc-text-light">{new Date(c.created_at).toLocaleString("zh-CN", { hour12: false })}</span>
                </div>
                <div className="flex flex-shrink-0 gap-2">
                  <button onClick={() => handleComment("approved", c.id)} disabled={processing.has(c.id)} className="mc-btn text-xs" style={{ background: "var(--mc-green)" }}>
                    {processing.has(c.id) ? "…" : "通过"}
                  </button>
                  <button onClick={() => handleComment("rejected", c.id)} disabled={processing.has(c.id)} className="mc-btn text-xs" style={{ background: "var(--mc-red)" }}>
                    {processing.has(c.id) ? "…" : "驳回"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 已通过评论 */}
      {tab === "approved" && (
        <div className="space-y-2">
          {bulk.toolbar(data.approved_comments.map(item => item.id))}
          {data.approved_comments.length === 0 ? (
            <div className="mc-panel p-4 text-center text-sm text-mc-text-light">暂无已通过评论</div>
          ) : (
            data.approved_comments.map((c) => (
              <div key={c.id} className="mc-panel flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
                {bulk.select(c.id, `评论 #${c.id}`)}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mc-title text-xs text-mc-text">{c.user_name || `用户#${c.user_id}`}</span>
                    <span className="mc-tag text-xs" style={{ background: "var(--mc-green)", color: "#fff" }}>已通过</span>
                    <span className="text-xs text-mc-text-light"><LikeOutlined /> {c.likes}</span>
                    {c.event_title && <span className="text-xs text-mc-text-light">活动：{c.event_title}</span>}
                  </div>
                  <p className="mt-1 text-sm text-mc-text-light">{c.content}</p>
                  <span className="text-xs text-mc-text-light">{new Date(c.created_at).toLocaleString("zh-CN", { hour12: false })}</span>
                </div>
                <button onClick={() => handleDeleteComment(c.id)} disabled={processing.has(c.id)} className="mc-btn mc-btn-stone text-xs text-mc-red">
                  删除
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
