"use client";

import { useCallback, useEffect, useState } from "react";
import { CloseOutlined } from "@ant-design/icons";

export interface GalleryPhoto {
  id: number;
  image_url: string;
  caption: string;
  is_pinned?: number;
}

interface GalleryModalProps {
  photos: GalleryPhoto[];
  initialIndex?: number;
  onClose: () => void;
}

/**
 * 巨型合影轮播模态框：
 * 顶部计数 + 关闭；中部大图（左右箭头切换）；下方文字说明，最下方缩略图导航
 * 支持键盘 ←/→ 切换、Esc 关闭
 */
export function GalleryModal({ photos, initialIndex = 0, onClose }: GalleryModalProps) {
  const [index, setIndex] = useState(initialIndex);
  const total = photos.length;
  const current = photos[index] || photos[0];

  const prev = useCallback(() => setIndex((i) => (i - 1 + total) % total), [total]);
  const next = useCallback(() => setIndex((i) => (i + 1) % total), [total]);

  // 键盘控制
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "ArrowRight") next();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, prev, next]);

  if (total === 0) return null;

  return (
    <div role="dialog" aria-label="社区活动合影" className="fixed inset-0 z-[70] flex flex-col overflow-hidden" style={{ background: "rgba(8,12,4,0.94)" }} onClick={onClose}>
      {/* 顶部栏 */}
      <div
        className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="mc-title text-xs text-white/80">
          社区活动合影 {index + 1} / {total}
        </span>
        <button
          onClick={onClose}
          className="mc-btn mc-btn-stone text-xs"
          title="关闭 (Esc)"
        >
          <CloseOutlined /> 关闭
        </button>
      </div>

      {/* 中部大图 */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-2"
        onClick={(e) => e.stopPropagation()}
      >
        {current && (
          <img
            key={current.id}
            src={current.image_url}
            alt={current.caption || `合影 ${index + 1}`}
            decoding="async"
            fetchPriority="high"
            className="max-h-full max-w-full"
            style={{ objectFit: "contain", imageRendering: "auto" }}
          />
        )}

        {/* 左右切换 */}
        <button
          onClick={prev}
          aria-label="上一张"
          className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-xl text-white/70 hover:text-mc-neon"
          style={{
            background: "rgba(0,0,0,0.45)",
            border: "2px solid rgba(255,255,255,0.35)",
          }}
        >
          ◀
        </button>
        <button
          onClick={next}
          aria-label="下一张"
          className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-xl text-white/70 hover:text-mc-neon"
          style={{
            background: "rgba(0,0,0,0.45)",
            border: "2px solid rgba(255,255,255,0.35)",
          }}
        >
          ▶
        </button>
      </div>

      {/* 下方：文字说明 + 缩略图导航（说明在导航上方） */}
      <div
        className="mx-auto w-full max-w-5xl px-4 pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <p
          className="mb-3 min-h-[1.6rem] text-center text-sm leading-relaxed text-white/90"
          style={{ fontFamily: "var(--font-pixel-body)" }}
        >
          {current?.caption ? (
            current.caption
          ) : (
            <span className="text-white/40">（暂无说明，管理员可在后台补充）</span>
          )}
        </p>

        {/* 缩略图导航（内层 mx-auto 居中；超出宽度时自动左对齐，保证最左侧照片可完整滚动到） */}
        <div className="flex overflow-x-auto pb-1">
          <div className="mx-auto flex items-center gap-2">
            {photos.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setIndex(i)}
                title={p.caption || `照片 ${i + 1}`}
                className="shrink-0"
                style={{
                  border: i === index ? "3px solid var(--mc-neon)" : "2px solid rgba(255,255,255,0.35)",
                  boxShadow: i === index ? "0 0 10px var(--mc-neon-soft)" : "none",
                  opacity: i === index ? 1 : 0.6,
                }}
              >
                <img
                  src={p.image_url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="block h-12 w-16 object-cover"
                  style={{ imageRendering: "auto" }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
