"use client";

import React, { createContext, useContext, useState, useRef, useCallback } from "react";
import { fetcher } from "@/lib";

// ---- 类型 ----

export interface UploadItem {
  id: string;
  filename: string;
  totalSize: number;
  uploaded: number;
  progress: number; // 0-100
  speed: number; // bytes/s
  eta: number; // 剩余秒数
  status: "init" | "uploading" | "paused" | "completing" | "done" | "error" | "cancelled";
  error?: string;
  publicUrl?: string;
  startTime: number;
}

interface InitMeta {
  key: string;
  uploadId: string;
  parts: { partNumber: number; url: string }[];
  totalParts: number;
  chunkSize: number;
  publicUrl: string;
}

interface UploadContextValue {
  uploads: UploadItem[];
  addUpload: (file: File, customName?: string) => Promise<void>;
  pauseUpload: (id: string) => void;
  resumeUpload: (id: string) => void;
  cancelUpload: (id: string) => void;
  removeUpload: (id: string) => void;
}

const UploadContext = createContext<UploadContextValue>({
  uploads: [],
  addUpload: async () => {},
  pauseUpload: () => {},
  resumeUpload: () => {},
  cancelUpload: () => {},
  removeUpload: () => {},
});

export function useUploadManager() {
  return useContext(UploadContext);
}

const CONCURRENCY = 3;
const SPEED_WINDOW = 3;

export function formatTime(s: number): string {
  if (!isFinite(s) || s <= 0) return "--";
  const min = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  if (min > 0) return `${min} 分 ${sec} 秒`;
  return `${sec} 秒`;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / 1024 / 1024).toFixed(1)} MB/s`;
}

// ---- Provider ----

export function UploadManager({ children }: { children: React.ReactNode }) {
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const uploadsRef = useRef<UploadItem[]>([]);

  // 分片上传元数据（key → meta），pause/resume 复用
  const metaRef = useRef<Map<string, InitMeta>>(new Map());
  // 已完成分片的 ETag（uploadId → Map<partNumber, ETag>）
  const eTagsRef = useRef<Map<string, Map<number, string>>>(new Map());
  // 暂停信号
  const pausedRef = useRef<Map<string, boolean>>(new Map());
  // 活跃的 XHR 列表（用于暂停时 abort）
  const xhrsRef = useRef<Map<string, XMLHttpRequest[]>>(new Map());

  const updateUpload = useCallback((id: string, patch: Partial<UploadItem>) => {
    setUploads((prev) => {
      const next = prev.map((u) => (u.id === id ? { ...u, ...patch } : u));
      uploadsRef.current = next;
      return next;
    });
  }, []);

  const pauseUpload = useCallback((id: string) => {
    pausedRef.current.set(id, true);
    // abort 所有活跃的 XHR
    const xhrs = xhrsRef.current.get(id) || [];
    xhrs.forEach((x) => { try { x.abort(); } catch {} });
    xhrsRef.current.set(id, []);
    updateUpload(id, { status: "paused", speed: 0, eta: 0 });
  }, [updateUpload]);

  const resumeUpload = useCallback((id: string, file?: File) => {
    pausedRef.current.set(id, false);
    updateUpload(id, { status: "uploading" });
    // 重启 worker
    const meta = metaRef.current.get(id);
    const cur = uploadsRef.current.find((u) => u.id === id);
    if (!meta || !cur) return;
    startChunkWorkers(id, cur, meta);
  }, [updateUpload]);

  const cancelUpload = useCallback((id: string) => {
    pausedRef.current.set(id, true);
    const xhrs = xhrsRef.current.get(id) || [];
    xhrs.forEach((x) => { try { x.abort(); } catch {} });
    xhrsRef.current.set(id, []);
    updateUpload(id, { status: "cancelled" });

    // 通知服务器取消
    const meta = metaRef.current.get(id);
    if (meta) {
      fetcher("/api/admin/upload-multipart/abort", {
        method: "POST",
        body: JSON.stringify({ key: meta.key, uploadId: meta.uploadId }),
      }).catch(() => {});
    }
    // 清理
    metaRef.current.delete(id);
    eTagsRef.current.delete(id);
    pausedRef.current.delete(id);
  }, [updateUpload]);

  const removeUpload = useCallback((id: string) => {
    setUploads((prev) => prev.filter((u) => u.id !== id));
    metaRef.current.delete(id);
    eTagsRef.current.delete(id);
    pausedRef.current.delete(id);
    xhrsRef.current.delete(id);
  }, []);

  // ---- 分片上传核心逻辑 ----

  function startChunkWorkers(
    id: string,
    item: UploadItem,
    meta: InitMeta,
  ) {
    const { parts, totalParts, chunkSize, publicUrl, key, uploadId } = meta;
    const eTags = eTagsRef.current.get(id) || new Map();
    eTagsRef.current.set(id, eTags);

    // 已完成的分片号集合（跳过这些分片）
    const doneParts = new Set(eTags.keys());

    // 每片当前上传进度（用于平滑显示）
    const perPartProgress = new Map<number, number>(); // partNumber → loaded bytes
    // 已确认完成的字节数
    let committedBytes = Array.from(eTags.entries()).reduce((sum, [pn]) => {
      const start = (pn - 1) * chunkSize;
      const end = Math.min(start + chunkSize, item.totalSize);
      return sum + (end - start);
    }, 0);

    const speedHistory: { time: number; bytes: number }[] = [];
    const activeXHRs: XMLHttpRequest[] = [];
    xhrsRef.current.set(id, activeXHRs);

    // 实时进度计算函数
    function calcProgress() {
      const inFlightBytes = Array.from(perPartProgress.values()).reduce((s, v) => s + v, 0);
      const totalBytes = committedBytes + inFlightBytes;
      const progress = item.totalSize > 0 ? Math.round((totalBytes / item.totalSize) * 100) : 0;
      return { totalBytes, progress };
    }

    // 速度/ETA 定时器——每秒刷新
    const ticker = setInterval(() => {
      const { totalBytes, progress } = calcProgress();
      const now = Date.now();
      speedHistory.push({ time: now, bytes: totalBytes });
      while (speedHistory.length > 1 && now - speedHistory[0].time > SPEED_WINDOW * 1000) {
        speedHistory.shift();
      }
      let speed = 0;
      if (speedHistory.length >= 2) {
        const first = speedHistory[0];
        const last = speedHistory[speedHistory.length - 1];
        const dt = (last.time - first.time) / 1000;
        if (dt > 0) speed = (last.bytes - first.bytes) / dt;
      }
      const remaining = item.totalSize - totalBytes;
      const eta = speed > 0 ? remaining / speed : 0;

      updateUpload(id, { uploaded: totalBytes, progress, speed, eta });
    }, 1000);

    // 上传单个分片（带进度回调）
    async function uploadPart(
      partUrl: string,
      chunk: Blob,
      partNumber: number,
    ): Promise<{ partNumber: number; eTag: string }> {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeXHRs.push(xhr);

        // ★ 关键：监听上传进度，实时更新 perPartProgress
        xhr.upload.addEventListener("progress", (e) => {
          if (e.lengthComputable) {
            perPartProgress.set(partNumber, e.loaded);
          }
        });

        xhr.addEventListener("load", () => {
          activeXHRs.splice(activeXHRs.indexOf(xhr), 1);
          if (xhr.status >= 200 && xhr.status < 300) {
            const eTag = xhr.getResponseHeader("ETag") || `"${partNumber}"`;
            // 分片完成：从 in-flight 移除，加入 committed
            perPartProgress.delete(partNumber);
            committedBytes += chunk.size;
            resolve({ partNumber, eTag });
          } else {
            reject(new Error(`分片 ${partNumber} 上传失败: HTTP ${xhr.status}`));
          }
        });

        xhr.addEventListener("error", () => {
          activeXHRs.splice(activeXHRs.indexOf(xhr), 1);
          perPartProgress.delete(partNumber);
          reject(new Error(`分片 ${partNumber} 网络错误`));
        });

        xhr.addEventListener("abort", () => {
          activeXHRs.splice(activeXHRs.indexOf(xhr), 1);
          perPartProgress.delete(partNumber);
          reject(new Error("PAUSE_OR_CANCEL"));
        });

        xhr.timeout = 0;
        xhr.open("PUT", partUrl);
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.send(chunk);
      });
    }

    // Worker 任务：从待传分片中取任务
    let nextPartIdx = 0;
    const pendingParts = parts.filter((p) => !doneParts.has(p.partNumber));
    // 按 partNumber 排序确保顺序
    pendingParts.sort((a, b) => a.partNumber - b.partNumber);

    const uploadPartTask = async (): Promise<void> => {
      while (nextPartIdx < pendingParts.length) {
        // 检查暂停/取消
        if (pausedRef.current.get(id)) {
          return; // 暂停：退出 worker，保留进度
        }
        const cur = uploadsRef.current.find((u) => u.id === id);
        if (cur?.status === "cancelled") return;

        const idx = nextPartIdx++;
        const part = pendingParts[idx];
        const start = (part.partNumber - 1) * chunkSize;
        const end = Math.min(start + chunkSize, item.totalSize);

        // 需要拿到原始 File 来 slice。从 meta 关联的原始文件中取。
        // 由于我们无法从 ref 中取 File，我们存储时直接 slices。
        // 但实际上 File 在 addUpload 时已经可用，resume 时需要重新传入。
        // 简化：把文件存储在一个 WeakMap 或全局 ref 中。
        // 这里用一个文件缓存 ref。
        const file = fileRef.current.get(id);
        if (!file) {
          // 文件引用丢失，无法继续
          updateUpload(id, { status: "error", error: "文件引用丢失，请重新上传" });
          return;
        }
        const chunk = file.slice(start, end);

        try {
          const result = await uploadPart(part.url, chunk, part.partNumber);
          eTags.set(result.partNumber, result.eTag);
          // 字节数已在 uploadPart 完成回调里累加过，这里不要重复计数（否则进度会超过 100%）
        } catch (err: any) {
          if (err.message === "PAUSE_OR_CANCEL") {
            return; // 被暂停，退出
          }
          // 其他错误：重试该分片
          nextPartIdx--; // 重试同一个分片
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
    };

    // 启动 CONCURRENCY 个 worker
    const workers = Array.from({ length: CONCURRENCY }, () => uploadPartTask());

    Promise.all(workers).then(async () => {
      clearInterval(ticker);
      xhrsRef.current.delete(id);

      const cur = uploadsRef.current.find((u) => u.id === id);
      if (!cur) return;
      if (cur.status === "cancelled") return;
      if (cur.status === "paused") return; // 等待 resume

      // 所有分片上传完成 → 合并
      updateUpload(id, { status: "completing", speed: 0, eta: 0, progress: 100 });

      try {
        await fetcher("/api/admin/upload-multipart/complete", {
          method: "POST",
          body: JSON.stringify({
            key,
            uploadId,
            parts: Array.from(eTags.entries()).map(([PartNumber, ETag]) => ({ PartNumber, ETag })),
          }),
        });

        updateUpload(id, {
          status: "done",
          uploaded: item.totalSize,
          progress: 100,
          publicUrl,
          speed: 0,
          eta: 0,
        });
      } catch (e: any) {
        updateUpload(id, { status: "error", error: e.message || "合并分片失败", speed: 0, eta: 0 });
      }
    });
  }

  // 缓存 File 对象（resume 时需要）
  const fileRef = useRef<Map<string, File>>(new Map());

  // 启动分片上传（可选自定义文件名，留空用原文件名）
  const addUpload = useCallback(async (file: File, customName?: string) => {
    const id = `upload_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const startTime = Date.now();
    const filename = (customName || "").trim() || file.name;

    fileRef.current.set(id, file);
    pausedRef.current.set(id, false);

    const initItem: UploadItem = {
      id,
      filename,
      totalSize: file.size,
      uploaded: 0,
      progress: 0,
      speed: 0,
      eta: 0,
      status: "init",
      startTime,
    };

    setUploads((prev) => [...prev, initItem]);
    uploadsRef.current = [...uploadsRef.current, initItem];

    try {
      // 1. 请求 init API
      const initResp = await fetcher<{
        uploadId: string; key: string; parts: { partNumber: number; url: string }[];
        contentDisposition: string | null; publicUrl: string;
        totalParts: number; chunkSize: number;
      }>("/api/admin/upload-multipart/init", {
        method: "POST",
        body: JSON.stringify({
          filename,
          contentType: file.type || "application/octet-stream",
          fileSize: file.size,
        }),
      });

      const meta: InitMeta = {
        key: initResp.key,
        uploadId: initResp.uploadId,
        parts: initResp.parts,
        totalParts: initResp.totalParts,
        chunkSize: initResp.chunkSize,
        publicUrl: initResp.publicUrl,
      };
      metaRef.current.set(id, meta);

      updateUpload(id, { status: "uploading" });

      // 2. 启动分片上传 workers
      startChunkWorkers(id, initItem, meta);
    } catch (e: any) {
      updateUpload(id, { status: "error", error: e.message || "初始化失败", speed: 0, eta: 0 });
    }
  }, [updateUpload]);

  return (
    <UploadContext.Provider value={{ uploads, addUpload, pauseUpload, resumeUpload, cancelUpload, removeUpload }}>
      {children}
    </UploadContext.Provider>
  );
}
