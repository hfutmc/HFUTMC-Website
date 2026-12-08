"use client";

import { useEffect, useState, useCallback } from "react";
import { fetcher } from "@/lib";
import { SUBMISSION_STATUS_LABEL } from "@/types";
import type { SubmissionItem, SubmissionListResp, SubmissionStatus } from "@/types";
import { LoadingBox, Th, Td, Modal, formatTime } from "./admin-shared";

function statusBg(s: SubmissionStatus): string {
  switch (s) {
    case "pending": return "var(--mc-gold)";
    case "approved": return "var(--mc-green)";
    case "rejected": return "var(--mc-red)";
    default: return "var(--mc-stone)";
  }
}

export function SubmissionTab() {
  const [items, setItems] = useState<SubmissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<SubmissionStatus | "">("");
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [reviewModal, setReviewModal] = useState<SubmissionItem | null>(null);
  const [reviewRemark, setReviewRemark] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const url = filter
        ? `/api/submissions?page=1&page_size=100&status=${filter}`
        : "/api/submissions?page=1&page_size=100";
      const data = await fetcher<SubmissionListResp>(url);
      setItems(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  async function onReview(status: SubmissionStatus) {
    if (!reviewModal) return;
    setReviewingId(reviewModal.id);
    setError("");
    try {
      await fetcher(`/api/submissions/${reviewModal.id}`, {
        method: "PUT",
        body: JSON.stringify({ status, review_remark: reviewRemark }),
      });
      setItems((arr) =>
        arr.map((s) =>
          s.id === reviewModal.id
            ? { ...s, status, review_remark: reviewRemark }
            : s,
        ),
      );
      setReviewModal(null);
      setReviewRemark("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "审核失败");
    } finally {
      setReviewingId(null);
    }
  }

  function openReview(item: SubmissionItem) {
    setReviewModal(item);
    setReviewRemark(item.review_remark || "");
  }

  if (loading) return <LoadingBox />;

  return (
    <div className="space-y-4">
      {error && (
        <div className="mc-panel p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>
          {error}
        </div>
      )}

      {/* 筛选按钮 */}
      <div className="flex gap-2">
        {(["", "pending", "approved", "rejected"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className="mc-btn text-xs"
            style={filter === s ? { backgroundColor: "var(--mc-green-dark)" } : { backgroundColor: "var(--mc-stone)" }}
          >
            {s === "" ? "全部" : SUBMISSION_STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">暂无投稿数据</div>
      ) : (
        <div className="mc-panel overflow-x-auto p-0">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: "var(--mc-green-dark)" }}>
                <Th>活动名称</Th>
                <Th>投稿人</Th>
                <Th>时间</Th>
                <Th>状态</Th>
                <Th>操作</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id} className="border-t-2 border-mc-text/20">
                  <Td>
                    <span className="mc-title text-xs text-mc-text">{s.title}</span>
                  </Td>
                  <Td>
                    <span className="text-xs text-mc-text-light">{s.user_name}</span>
                  </Td>
                  <Td>
                    <span className="text-xs text-mc-text-light">{formatTime(s.created_at)}</span>
                  </Td>
                  <Td>
                    <span
                      className="mc-tag text-xs"
                      style={{ backgroundColor: statusBg(s.status), color: s.status === "pending" ? "var(--mc-text)" : "#fff" }}
                    >
                      {SUBMISSION_STATUS_LABEL[s.status]}
                    </span>
                  </Td>
                  <Td>
                    <button
                      onClick={() => openReview(s)}
                      className="mc-btn mc-btn-stone text-xs px-2 py-1"
                    >
                      {s.status === "pending" ? "审核" : "查看"}
                    </button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 审核模态框 */}
      {reviewModal && (
        <Modal title="审核投稿" onClose={() => { setReviewModal(null); setReviewRemark(""); }}>
          <div className="space-y-3 text-xs text-mc-text">
            <div>
              <span className="mc-title">活动名称：</span>
              {reviewModal.title}
            </div>
            <div>
              <span className="mc-title">投稿人：</span>
              {reviewModal.user_name}
            </div>
            <div>
              <span className="mc-title">投稿时间：</span>
              {formatTime(reviewModal.created_at)}
            </div>
            <div>
              <span className="mc-title block mb-1">活动说明：</span>
              <div className="mc-panel p-2 text-mc-text" style={{ maxHeight: "150px", overflowY: "auto", background: "var(--mc-bg-panel)" }}>
                {reviewModal.content}
              </div>
            </div>
            {reviewModal.status === "pending" ? (
              <>
                <div>
                  <span className="mc-title block mb-1">审核备注：</span>
                  <textarea
                    value={reviewRemark}
                    onChange={(e) => setReviewRemark(e.target.value)}
                    className="mc-input w-full p-2 text-xs"
                    rows={2}
                    placeholder="可选，如驳回原因"
                    maxLength={500}
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => onReview("approved")}
                    disabled={reviewingId !== null}
                    className="mc-btn flex-1 text-sm"
                    style={{ backgroundColor: "var(--mc-green)" }}
                  >
                    {reviewingId === reviewModal.id ? "处理中..." : "通过"}
                  </button>
                  <button
                    onClick={() => onReview("rejected")}
                    disabled={reviewingId !== null}
                    className="mc-btn flex-1 text-sm"
                    style={{ backgroundColor: "var(--mc-red)" }}
                  >
                    {reviewingId === reviewModal.id ? "处理中..." : "驳回"}
                  </button>
                </div>
              </>
            ) : (
              <div>
                <span className="mc-title">审核备注：</span>
                <span className="text-mc-text-light">{reviewModal.review_remark || "无"}</span>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
