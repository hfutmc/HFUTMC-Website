"use client";

import { useState } from "react";

/**
 * 勋章图标
 * medalKey 形如 "backstab:participation"，对应 public/medals/{slug}/{rank}.{png|jpg}
 * 悬浮显示 title 文字提示（如「背刺 2025-03-07 名次章(金)」）
 */

/** 勋章图扩展名顺序：优先 png，失败回退 jpg（部分勋章图是 jpg 格式） */
const MEDAL_EXTS = ["png", "jpg"];

export function medalImgUrl(medalKey: string): string {
  const [slug, rank] = medalKey.split(":");
  if (!slug || !rank) return "";
  return `/medals/${encodeURIComponent(slug)}/${encodeURIComponent(rank)}.png`;
}

/** 勋章图基础路径（不带扩展名），供组件内部做扩展名回退 */
function medalBasePath(medalKey: string): string {
  const [slug, rank] = medalKey.split(":");
  if (!slug || !rank) return "";
  return `/medals/${encodeURIComponent(slug)}/${encodeURIComponent(rank)}`;
}

export function MedalIcon({
  medalKey,
  title,
  size = 32,
  className = "",
  grayscale = false,
  dimmed = false,
}: {
  medalKey: string;
  title?: string;
  size?: number;
  className?: string;
  grayscale?: boolean; // 未佩戴/不可选时置灰
  dimmed?: boolean;    // 减弱亮度（如未佩戴的勋章）
}) {
  // 扩展名回退：png 加载失败自动切 jpg；全部失败则隐藏（该勋章图不存在）
  const [extIdx, setExtIdx] = useState(0);
  const base = medalBasePath(medalKey);
  if (!base || extIdx >= MEDAL_EXTS.length) return null;

  return (
    <img
      src={`${base}.${MEDAL_EXTS[extIdx]}`}
      alt={title || medalKey}
      title={title || medalKey}
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      onError={() => setExtIdx((i) => i + 1)}
      className={className}
      style={{
        width: size,
        height: size,
        objectFit: "contain",
        filter: grayscale ? "grayscale(1)" : dimmed ? "brightness(0.55)" : undefined,
        opacity: dimmed ? 0.8 : 1,
      }}
    />
  );
}
