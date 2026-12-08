"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { fetcher, useAuth, getToken } from "@/lib";
import { SUBMISSION_STATUS_LABEL } from "@/types";
import type { SubmissionItem } from "@/types";
import { UploadOutlined } from "@ant-design/icons";

function statusBg(status: string): string {
  switch (status) {
    case "pending": return "var(--mc-gold)";
    case "approved": return "var(--mc-green)";
    case "rejected": return "var(--mc-red)";
    default: return "var(--mc-stone)";
  }
}

/** 任意图片 → 居中截取正方形并压缩为 50x50 PNG（勋章用） */
function makeMedalFile(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    // 解码超时（超大图/慢设备解码可能较久），超时报错而不是一直卡住
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      reject(new Error("图片解码超时，请换一张小一点的图片"));
    }, 10_000);
    img.onload = () => {
      try {
        if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
          throw new Error("图片尺寸无效");
        }
        const S = 50;
        const canvas = document.createElement("canvas");
        canvas.width = S;
        canvas.height = S;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("无法处理图片");
        // cover 模式：图片铺满 50x50、居中，超出部分裁掉（任意比例都出满幅）
        const scale = Math.max(S / img.naturalWidth, S / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
        canvas.toBlob((blob) => {
          clearTimeout(timer);
          URL.revokeObjectURL(url);
          if (blob) resolve(new File([blob], "medal.png", { type: "image/png" }));
          else reject(new Error("图片处理失败，请换一张试试"));
        }, "image/png");
      } catch (err) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
        reject(err instanceof Error ? err : new Error("图片处理失败"));
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      // 带上文件类型/大小，方便用户判断是格式问题还是文件损坏
      reject(new Error(`无法读取该图片（${file.type || "未知格式"}，${(file.size / 1024).toFixed(0)}KB）。请使用 PNG/JPEG/WebP 格式的图片`));
    };
    img.src = url;
  });
}

export default function SubmitPage() {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  // 勋章投稿（选填）：50x50 像素，按活动名命名
  const [medalFile, setMedalFile] = useState<File | null>(null);
  const [medalPreview, setMedalPreview] = useState("");
  const [medalUploading, setMedalUploading] = useState(false);
  const medalRef = useRef<HTMLInputElement>(null);

  // 已投稿列表
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const loadMySubmissions = useCallback(async () => {
    if (!user) { setLoadingList(false); return; }
    setLoadingList(true);
    try {
      const data = await fetcher<{ items: SubmissionItem[] }>("/api/submissions/my");
      setSubmissions(data.items || []);
    } catch {
      setSubmissions([]);
    } finally {
      setLoadingList(false);
    }
  }, [user]);

  useEffect(() => { loadMySubmissions(); }, [loadMySubmissions]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !desc.trim()) {
      setError("请填写活动名称和说明");
      return;
    }
    setSubmitting(true);
    setError("");
    setMsg("");
    try {
      // 1) 若上传了勋章图 → 先按活动名上传（服务端校验 50x50），得到勋章 slug
      let medalSlug = "";
      if (medalFile) {
        setMedalUploading(true);
        const form = new FormData();
        form.append("title", title.trim());
        form.append("file", medalFile);
        const res = await fetch("/api/medals/upload", {
          method: "POST",
          headers: { Authorization: `Bearer ${getToken() || ""}` },
          body: form,
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.code !== 0) {
          throw new Error(body.message || "勋章上传失败");
        }
        medalSlug = body.data?.slug || "";
      }
      // 2) 提交投稿（携带勋章 slug，管理员审核后可一键沿用到活动）
      await fetcher("/api/submissions", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), content: desc.trim(), medal_slug: medalSlug }),
      });
      setMsg(medalSlug ? "投稿已提交！你的勋章已存入投稿库，我们会在审核后发布。" : "投稿已提交！我们会尽快审核。感谢你的参与！");
      setTitle("");
      setDesc("");
      setMedalFile(null);
      setMedalPreview("");
      if (medalRef.current) medalRef.current.value = "";
      loadMySubmissions(); // 刷新列表
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败");
    } finally {
      setMedalUploading(false);
      setSubmitting(false);
    }
  }

  // 选择勋章图：任意图片 → 居中截取正方形并压缩为 50x50 PNG
  // （用户上传截图或任意比例图片都能用，不再要求手工做成 50x50）
  async function onMedalPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("请选择图片文件");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("图片不能超过 10MB");
      return;
    }
    try {
      const medal = await makeMedalFile(file);
      setError("");
      setMedalFile(medal);
      setMedalPreview(URL.createObjectURL(medal));
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片处理失败");
    } finally {
      if (medalRef.current) medalRef.current.value = "";
    }
  }

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      <div className="mc-panel mb-6 p-6">
        <div className="flex items-center gap-4">
          <span className="mc-float text-3xl">📝</span>
          <div>
            <h1 className="mc-title text-xl text-mc-text">活动投稿</h1>
            <p className="mt-1 text-xs text-mc-text-light">提交你的活动创意，让更多人参与进来。投稿将经管理员审核后发布。</p>
          </div>
        </div>
      </div>

      {/* 投稿表单 */}
      <div className="mc-panel mb-6 p-6">
        {!user ? (
          <div className="py-8 text-center text-sm text-mc-text-light">
            请先登录后再投稿。点击右上角"登录"按钮。
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="border-2 border-mc-red bg-red-50 p-3 text-sm text-mc-red">
                {error}
              </div>
            )}
            {msg && (
              <div className="border-2 border-mc-green bg-green-50 p-3 text-sm text-mc-green">
                {msg}
              </div>
            )}

            <div>
              <label className="mc-title mb-1 block text-xs text-mc-text">
                活动名称 <span className="text-mc-red">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mc-panel w-full border-2 p-3 text-sm text-mc-text outline-none focus:border-mc-green"
                style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff" }}
                placeholder="给你的活动起个名字吧"
                maxLength={100}
              />
            </div>

            <div>
              <label className="mc-title mb-1 block text-xs text-mc-text">
                活动说明 <span className="text-mc-red">*</span>
              </label>
              <textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                className="mc-panel w-full border-2 p-3 text-sm text-mc-text outline-none focus:border-mc-green"
                style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff", minHeight: "160px" }}
                placeholder="描述你的活动玩法、规则和预期奖励"
                maxLength={2000}
              />
              <p className="mt-1 text-right text-xs text-mc-text-light">
                {desc.length}/2000
              </p>
            </div>

            {/* 勋章投稿（选填）：任意图片自动截取压缩为 50x50，按活动名命名 */}
            <div>
              <label className="mc-title mb-1 block text-xs text-mc-text">
                <UploadOutlined /> 活动勋章 <span className="text-mc-text-light">（选填，自动截取为 50x50）</span>
              </label>
              <div className="flex items-center gap-3">
                <input
                  ref={medalRef}
                  type="file"
                  accept="image/*"
                  onChange={onMedalPick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => medalRef.current?.click()}
                  className="mc-btn mc-btn-stone text-sm"
                  disabled={medalUploading}
                >
                  {medalUploading ? "上传中..." : medalFile ? "重新选择" : "选择勋章图片"}
                </button>
                {medalPreview && (
                  <>
                    <img
                      src={medalPreview}
                      alt="勋章预览"
                      className="border-2"
                      style={{ width: 50, height: 50, borderColor: "var(--mc-green-dark)", imageRendering: "pixelated" }}
                    />
                    <button
                      type="button"
                      onClick={() => { setMedalFile(null); setMedalPreview(""); if (medalRef.current) medalRef.current.value = ""; }}
                      className="text-xs text-mc-red hover:underline"
                    >
                      移除
                    </button>
                  </>
                )}
              </div>
              <p className="mt-1 text-xs text-mc-text-light">
                上传任意图片（截图、设计图均可），将自动居中截取并压缩为 50x50 参与章，存入投稿库并按「{title.trim() || "活动名称"}」命名；管理员审核后即可用于活动颁奖。
              </p>
            </div>

            <div className="flex gap-3">
              <button type="submit" disabled={submitting} className="mc-btn flex-1 text-sm">
                {submitting ? "提交中..." : "提交投稿"}
              </button>
              <button
                type="button"
                onClick={() => { setTitle(""); setDesc(""); setError(""); setMsg(""); }}
                className="mc-btn mc-btn-stone text-sm"
              >
                重置
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 已投稿列表 */}
      {user && (
        <div className="mc-panel p-6">
          <h2 className="mc-title mb-4 text-sm text-mc-text">我的投稿</h2>
          {loadingList ? (
            <div className="py-8 text-center text-xs text-mc-text-light">加载中...</div>
          ) : submissions.length === 0 ? (
            <div className="py-8 text-center text-xs text-mc-text-light">暂无投稿</div>
          ) : (
            <div className="space-y-3">
              {submissions.map((s) => (
                <div key={s.id} className="flex items-start justify-between border-2 border-mc-text/20 p-3">
                  <div className="flex-1 min-w-0">
                    <div className="mc-title text-sm text-mc-text truncate">{s.title}</div>
                    <div className="mt-1 text-xs text-mc-text-light line-clamp-2">{s.content}</div>
                    <div className="mt-1 text-xs text-mc-text-light">
                      {new Date(s.created_at).toLocaleString("zh-CN", { hour12: false })}
                    </div>
                  </div>
                  <div className="ml-3 flex shrink-0 flex-col items-end gap-1">
                    <span
                      className="mc-tag whitespace-nowrap text-xs"
                      style={{
                        backgroundColor: statusBg(s.status),
                        color: s.status === "pending" ? "var(--mc-text)" : "#fff",
                      }}
                    >
                      {SUBMISSION_STATUS_LABEL[s.status]}
                    </span>
                    {s.review_remark && s.status === "rejected" && (
                      <div className="mt-1 text-xs text-mc-red">驳回：{s.review_remark}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
