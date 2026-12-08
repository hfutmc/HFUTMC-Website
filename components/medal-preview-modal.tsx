"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { CloseOutlined, TrophyOutlined } from "@ant-design/icons";
import { PlayerChip } from "@/components/player-chip";

const MEDAL_EXTS = ["png", "jpg"];

const MEDAL_PRESENTATION = {
  participation: { material: "glass", rarity: "common", label: "纪念藏品", materialLabel: "晶体玻璃" },
  bronze: { material: "enamel", rarity: "uncommon", label: "精良藏品", materialLabel: "铜胎珐琅" },
  silver: { material: "metal", rarity: "rare", label: "稀有藏品", materialLabel: "拉丝秘银" },
  gold: { material: "holographic", rarity: "mythic", label: "神话藏品", materialLabel: "鎏金" },
} as const;

const DEFAULT_TILT_STYLE = {
  "--medal-rx": "0deg",
  "--medal-ry": "0deg",
  "--medal-shine-x": "50%",
  "--medal-shine-y": "35%",
  "--medal-shine-opacity": "0.14",
  "--medal-depth-x": "0px",
  "--medal-depth-y": "8px",
  "--medal-rim-light-x": "0px",
  "--medal-rim-light-y": "-4px",
  "--medal-rim-dark-x": "0px",
  "--medal-rim-dark-y": "4px",
  "--medal-holo-angle": "118deg",
  "--medal-parallax-x": "0px",
  "--medal-parallax-y": "0px",
} as CSSProperties;

/** 勋章预览：仅在单个弹窗内用 CSS 变量驱动 3D 倾斜和高光，避免 React 逐帧重渲染。 */
export function MedalPreviewModal({
  medalKey,
  title,
  submitter = "MendelPeas",
  onClose,
}: {
  medalKey: string;
  title: string;
  submitter?: string;
  onClose: () => void;
}) {
  const [extIdx, setExtIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const tiltRef = useRef<HTMLDivElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const [slug, rank] = medalKey.split(":");
  const presentation = MEDAL_PRESENTATION[rank as keyof typeof MEDAL_PRESENTATION] ?? MEDAL_PRESENTATION.participation;
  const src = slug && rank && extIdx < MEDAL_EXTS.length
    ? `/medals/${encodeURIComponent(slug)}/${encodeURIComponent(rank)}.${MEDAL_EXTS[extIdx]}`
    : "";

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [onClose]);

  function updateTilt(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const element = tiltRef.current;
    if (!element) return;

    const rect = element.getBoundingClientRect();
    const positionX = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const positionY = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const normalizedX = positionX * 2 - 1;
    const normalizedY = positionY * 2 - 1;

    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = requestAnimationFrame(() => {
      element.dataset.active = "true";
      element.style.setProperty("--medal-rx", `${(-normalizedY * 7).toFixed(2)}deg`);
      element.style.setProperty("--medal-ry", `${(normalizedX * 8).toFixed(2)}deg`);
      element.style.setProperty("--medal-shine-x", `${(positionX * 100).toFixed(1)}%`);
      element.style.setProperty("--medal-shine-y", `${(positionY * 100).toFixed(1)}%`);
      element.style.setProperty("--medal-shine-opacity", "0.32");
      element.style.setProperty("--medal-depth-x", `${(normalizedX * 11).toFixed(1)}px`);
      element.style.setProperty("--medal-depth-y", `${(9 + normalizedY * 6).toFixed(1)}px`);
      element.style.setProperty("--medal-rim-light-x", `${(-normalizedX * 5).toFixed(1)}px`);
      element.style.setProperty("--medal-rim-light-y", `${(-normalizedY * 5).toFixed(1)}px`);
      element.style.setProperty("--medal-rim-dark-x", `${(normalizedX * 4).toFixed(1)}px`);
      element.style.setProperty("--medal-rim-dark-y", `${(normalizedY * 4).toFixed(1)}px`);
      element.style.setProperty("--medal-holo-angle", `${(118 + normalizedX * 56 - normalizedY * 24).toFixed(1)}deg`);
      element.style.setProperty("--medal-parallax-x", `${(normalizedX * 7).toFixed(1)}px`);
      element.style.setProperty("--medal-parallax-y", `${(normalizedY * 7).toFixed(1)}px`);
      animationFrameRef.current = null;
    });
  }

  function resetTilt() {
    const element = tiltRef.current;
    if (!element) return;
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = null;
    element.dataset.active = "false";
    element.style.setProperty("--medal-rx", "0deg");
    element.style.setProperty("--medal-ry", "0deg");
    element.style.setProperty("--medal-shine-x", "50%");
    element.style.setProperty("--medal-shine-y", "35%");
    element.style.setProperty("--medal-shine-opacity", "0.14");
    element.style.setProperty("--medal-depth-x", "0px");
    element.style.setProperty("--medal-depth-y", "8px");
    element.style.setProperty("--medal-rim-light-x", "0px");
    element.style.setProperty("--medal-rim-light-y", "-4px");
    element.style.setProperty("--medal-rim-dark-x", "0px");
    element.style.setProperty("--medal-rim-dark-y", "4px");
    element.style.setProperty("--medal-holo-angle", "118deg");
    element.style.setProperty("--medal-parallax-x", "0px");
    element.style.setProperty("--medal-parallax-y", "0px");
  }

  return (
    <div
      className="medal-preview-modal fixed inset-0 z-[100] flex items-center justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${title}勋章预览`}
    >
      <div
        className="mc-panel medal-preview-panel mx-4 w-full max-w-md"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="medal-preview-header flex items-center justify-between">
          <span className="mc-title text-sm text-mc-text"><TrophyOutlined /> {title}</span>
          <span className="medal-preview-grade" data-rarity={presentation.rarity}>{presentation.label}</span>
          <button onClick={onClose} className="flex h-7 w-7 items-center justify-center text-sm text-mc-text-light transition-colors hover:bg-mc-red hover:text-white" title="关闭" aria-label="关闭勋章预览">
            <CloseOutlined />
          </button>
        </div>

        <div className="medal-preview-stage">
          <div
            className="medal-preview-orbit"
            onPointerMove={updateTilt}
            onPointerLeave={resetTilt}
          >
            <div
              ref={tiltRef}
              className="medal-preview-tilt"
              data-active="false"
              data-material={presentation.material}
              data-rarity={presentation.rarity}
              style={DEFAULT_TILT_STYLE}
            >
              <span aria-hidden="true" className="medal-preview-backplate" />
              {src && (
                <img
                  src={src}
                  alt={title}
                  draggable={false}
                  decoding="async"
                  fetchPriority="high"
                  onLoad={() => setLoaded(true)}
                  onError={() => { setLoaded(false); setExtIdx((index) => index + 1); }}
                  className="medal-preview-art select-none object-contain"
                  style={{ opacity: loaded ? 1 : 0 }}
                />
              )}
              <span aria-hidden="true" className="medal-preview-coating" />
              <span aria-hidden="true" className="medal-preview-sheen" />
              <span aria-hidden="true" className="medal-preview-rim" />
              <span aria-hidden="true" className="medal-preview-pedestal">
                <i>HFUT MC</i><b>{presentation.materialLabel}</b>
              </span>
              <span aria-hidden="true" className="medal-preview-shadow" />
            </div>
          </div>
          <p className="medal-preview-hint"><span aria-hidden="true" /> 移动鼠标，查看勋章反光与浮雕角度</p>
        </div>

        <div className="medal-preview-footer text-center text-xs text-mc-text-light">
          <span className="mc-title text-xs text-mc-text">投稿人：</span>
          <PlayerChip player={submitter} size={18} />
        </div>
      </div>
    </div>
  );
}
