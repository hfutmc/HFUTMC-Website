"use client";

import { useState, useEffect } from "react";
import { CheckOutlined, CloseOutlined } from "@ant-design/icons";
import { useUploadManager, formatTime, formatSize, formatSpeed } from "@/lib/upload-manager";

export function UploadFloatBubble() {
  const { uploads, pauseUpload, resumeUpload, cancelUpload, removeUpload } = useUploadManager();
  const [expanded, setExpanded] = useState(false);
  // 滚动超过 300px 时右侧会出现「回到顶部」按钮（floating-bubble），此时抬高气泡避免重叠
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 300);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const activeUploads = uploads.filter(
    (u) => u.status !== "done" && u.status !== "cancelled" && u.status !== "error",
  );
  const finalUploads = uploads.filter(
    (u) => u.status === "done" || u.status === "cancelled" || u.status === "error",
  );

  if (uploads.length === 0) return null;

  // 聚合进度（仅活跃中的）
  const avgProgress = activeUploads.length > 0
    ? Math.round(activeUploads.reduce((s, u) => s + u.progress, 0) / activeUploads.length)
    : 0;

  const hasPaused = activeUploads.some((u) => u.status === "paused");

  return (
    <div className={`fixed right-6 z-40 flex flex-col items-end gap-2 ${showTop ? "bottom-40" : "bottom-20"}`}>
      {/* 展开面板：深色背景保证文字清晰 */}
      {expanded && (
        <div
          className="mb-2 w-[340px] border-2 p-4"
          style={{ background: "var(--mc-bg-dark)", borderColor: "var(--mc-green)", maxHeight: "60vh", overflowY: "auto" }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="mc-title text-xs text-mc-text-light">上传进度</span>
            <button
              onClick={() => setExpanded(false)}
              className="text-xs text-mc-text-light hover:text-white"
            >
              <CloseOutlined />
            </button>
          </div>

          {activeUploads.length === 0 && finalUploads.length > 0 && (
            <p className="text-xs text-mc-text-light">所有上传已结束</p>
          )}

          {activeUploads.map((u) => (
            <UploadDetail
              key={u.id}
              item={u}
              onPause={pauseUpload}
              onResume={resumeUpload}
              onCancel={cancelUpload}
              onRemove={removeUpload}
            />
          ))}

          {finalUploads.map((u) => (
            <UploadDetail
              key={u.id}
              item={u}
              onPause={pauseUpload}
              onResume={resumeUpload}
              onCancel={cancelUpload}
              onRemove={removeUpload}
            />
          ))}
        </div>
      )}

      {/* 浮动气泡：深色底 + 白字 */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center gap-2 px-3 py-2 text-xs hover:scale-105 transition-transform"
        style={{ background: "var(--mc-bg-dark)", border: "2px solid var(--mc-green)", color: "#fff" }}
        title="上传进度"
      >
        {activeUploads.length > 0 ? (
          <>
            <span className="mc-title text-xs" style={{ color: hasPaused ? "var(--mc-gold)" : "var(--mc-green)" }}>
              {hasPaused ? "⏸" : `${avgProgress}%`}
            </span>
            <span className="text-mc-text-light">
              {activeUploads.length} 个{hasPaused ? "暂停中" : "上传中"}
            </span>
          </>
        ) : finalUploads.length > 0 ? (
          <>
            <span className="mc-title text-xs text-mc-green"><CheckOutlined /></span>
            <span className="text-mc-text-light">
              {finalUploads.length} 个已完成
            </span>
          </>
        ) : null}
      </button>
    </div>
  );
}

function UploadDetail({
  item,
  onPause,
  onResume,
  onCancel,
  onRemove,
}: {
  item: import("@/lib/upload-manager").UploadItem;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const isUploading = item.status === "uploading";
  const isPaused = item.status === "paused";
  const isActive = isUploading || isPaused || item.status === "completing" || item.status === "init";
  const isDone = item.status === "done";

  return (
    <div className="mb-3 border p-2" style={{ borderColor: "var(--mc-green)", borderWidth: 1 }}>
      <p className="truncate text-xs font-semibold text-mc-text-light" title={item.filename}>
        {item.filename}
      </p>

      {/* 进度条 */}
      {isActive && (
        <div className="mt-1 h-3 w-full overflow-hidden" style={{ border: "1px solid var(--mc-green)", backgroundColor: "#fff" }}>
          <div
            className="h-full transition-all duration-200"
            style={{
              width: `${item.progress}%`,
              backgroundColor: isPaused ? "var(--mc-gold)" :
                               item.status === "completing" ? "var(--mc-gold)" :
                               "var(--mc-green)",
            }}
          />
        </div>
      )}

      {/* 状态 */}
      <div className="mt-1 flex items-center justify-between">
        <div className="text-xs text-mc-text-light space-y-0.5">
          {isActive && (
            <>
              <span>{formatSize(item.uploaded)} / {formatSize(item.totalSize)} ({item.progress}%)</span>
              {isUploading && item.speed > 0 && (
                <>
                  <br />
                  <span>速度: {formatSpeed(item.speed)}</span>
                  {item.eta > 0 && <span> 剩余: {formatTime(item.eta)}</span>}
                </>
              )}
              {isPaused && <><br /><span className="text-mc-gold">暂停中</span></>}
              {item.status === "completing" && <><br /><span>正在合并分片...</span></>}
            </>
          )}
          {isDone && <span className="text-mc-green">上传完成</span>}
          {item.status === "error" && <span className="text-mc-red">{item.error || "上传失败"}</span>}
          {item.status === "cancelled" && <span className="text-mc-stone">已取消</span>}
        </div>

        <div className="flex items-center gap-1">
          {isUploading && (
            <button onClick={() => onPause(item.id)} className="text-xs text-mc-gold underline">
              暂停
            </button>
          )}
          {isPaused && (
            <button onClick={() => onResume(item.id)} className="text-xs text-mc-green underline">
              继续
            </button>
          )}
          {(isUploading || isPaused) && (
            <button onClick={() => onCancel(item.id)} className="text-xs text-mc-red underline">
              取消
            </button>
          )}
          {(isDone || item.status === "error" || item.status === "cancelled") && (
            <button onClick={() => onRemove(item.id)} className="text-xs text-mc-text-light underline">
              移除
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
