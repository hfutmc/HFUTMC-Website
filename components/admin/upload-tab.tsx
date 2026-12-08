"use client";

import { useRef, useState } from "react";
import { FileOutlined, FolderOpenOutlined, UploadOutlined } from "@ant-design/icons";
import { useUploadManager, formatSize, formatTime, formatSpeed } from "@/lib/upload-manager";

export function UploadTab() {
  const { uploads, addUpload, pauseUpload, resumeUpload, cancelUpload, removeUpload } = useUploadManager();
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  async function handleUpload() {
    const file = selectedFile || fileRef.current?.files?.[0];
    if (!file) return;
    addUpload(file);
    if (fileRef.current) fileRef.current.value = "";
    setSelectedFile(null);
  }

  return (
    <div className="space-y-4">
      <div className="mc-panel p-6">
        <h2 className="mc-title mb-4 text-lg text-mc-text">大文件上传（分片直传 R2）</h2>
        <p className="mb-4 text-xs text-mc-text-light">
          文件上传,支持分片与暂停
        </p>

        <div className="admin-upload-picker">
          <input
            ref={fileRef}
            type="file"
            className="sr-only"
            id="admin-large-file"
            onChange={(event) => setSelectedFile(event.target.files?.[0] || null)}
          />
          <label htmlFor="admin-large-file" className="admin-upload-picker__choose">
            <FolderOpenOutlined /> 选择文件
          </label>
          <div className="admin-upload-picker__name" title={selectedFile?.name || "尚未选择文件"}>
            <FileOutlined />
            <span>{selectedFile?.name || "尚未选择文件"}</span>
            {selectedFile && <small>{formatSize(selectedFile.size)}</small>}
          </div>
          <button onClick={handleUpload} className="mc-btn text-sm" disabled={!selectedFile}>
            <UploadOutlined /> 上传
          </button>
        </div>
      </div>

      {uploads.length > 0 && (
        <div className="mc-panel p-4">
          <h3 className="mc-title mb-3 text-sm text-mc-text">上传列表</h3>
          <div className="space-y-3">
            {uploads.map((item) => (
              <UploadRow
                key={item.id}
                item={item}
                onPause={pauseUpload}
                onResume={resumeUpload}
                onCancel={cancelUpload}
                onRemove={removeUpload}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UploadRow({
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
  const isError = item.status === "error";
  const isCancelled = item.status === "cancelled";

  return (
    <div className="border p-3" style={{ borderColor: "var(--mc-text)", borderWidth: 1 }}>
      <div className="flex items-center justify-between">
        <p className="text-sm text-mc-text font-semibold truncate max-w-[50%]" title={item.filename}>
          {item.filename}
        </p>
        <span className="mc-title text-xs" style={{
          color: isDone ? "var(--mc-green)" :
                 isError ? "var(--mc-red)" :
                 isCancelled ? "var(--mc-stone)" :
                 isPaused ? "var(--mc-gold)" :
                 "var(--mc-text)",
        }}>
          {item.status === "init" && "初始化..."}
          {isUploading && `${item.progress}%`}
          {isPaused && "已暂停"}
          {item.status === "completing" && "合并中"}
          {isDone && "完成"}
          {isError && "失败"}
          {isCancelled && "已取消"}
        </span>
      </div>

      {/* 进度条 */}
      {isActive && (
        <div className="mt-2 h-3 w-full overflow-hidden" role="progressbar" aria-label="上传进度" aria-valuenow={item.progress} style={{ border: "1px solid var(--mc-text)", backgroundColor: "#fff" }}>
          <div
            className="h-full transition-[width] duration-200"
            style={{
              width: `${item.progress}%`,
              backgroundColor: isPaused ? "var(--mc-gold)" :
                               item.status === "completing" ? "var(--mc-gold)" :
                               "var(--mc-green)",
            }}
          />
        </div>
      )}

      {/* 动态数据 */}
      {(isUploading || isPaused) && (
        <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-mc-text-light">
          <span>已上传 {formatSize(item.uploaded)} / {formatSize(item.totalSize)} ({item.progress}%)</span>
          {isUploading && item.speed > 0 && (
            <>
              <span>当前速度: {formatSpeed(item.speed)}</span>
              {item.eta > 0 && <span>剩余约 {formatTime(item.eta)}</span>}
            </>
          )}
          {isPaused && <span className="text-mc-gold">暂停中</span>}
          {item.status === "completing" && <span>正在合并分片...</span>}
        </div>
      )}

      {/* 操作按钮 */}
      <div className="mt-2 flex items-center gap-2">
        {isUploading && (
          <button onClick={() => onPause(item.id)} className="mc-btn mc-btn-stone text-xs">
            暂停
          </button>
        )}
        {isPaused && (
          <button onClick={() => onResume(item.id)} className="mc-btn text-xs">
            继续
          </button>
        )}
        {(isUploading || isPaused) && (
          <button onClick={() => onCancel(item.id)} className="text-xs text-mc-red underline">
            取消
          </button>
        )}
        {isDone && item.publicUrl && (
          <a href={item.publicUrl} target="_blank" rel="noopener noreferrer"
            className="admin-upload-result-link">
            {item.publicUrl}
          </a>
        )}
        {isError && (
          <span className="text-xs text-mc-red">{item.error}</span>
        )}
        {(isDone || isError || isCancelled) && (
          <button onClick={() => onRemove(item.id)} className="mc-btn mc-btn-stone text-xs">
            移除
          </button>
        )}
      </div>
    </div>
  );
}
