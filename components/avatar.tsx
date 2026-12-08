"use client";

import { useState } from "react";

interface AvatarProps {
  src: string;
  name?: string; // 用于 alt / 文字回退
  size?: number;  // 像素尺寸，默认 40
  className?: string;
}

/**
 * Minecraft 像素风格头像组件
 * - 正常加载时显示图片
 * - 加载失败时以角色名首字作为回退
 */
export function Avatar({ src, name, size = 40, className = "" }: AvatarProps) {
  const [error, setError] = useState(false);

  if (error || !src) {
    return (
      <div
        className={`mc-panel flex items-center justify-center text-center font-semibold text-white ${className}`}
        style={{
          width: size,
          height: size,
          minWidth: size,
          background: "var(--mc-stone)",
          border: "1px solid var(--mc-shadow)",
          imageRendering: "pixelated",
        }}
        role="img"
        aria-label={name ? `${name} 的头像未加载` : "头像未加载"}
        title={name}
      >
        <span aria-hidden="true">{name?.trim() ? Array.from(name.trim())[0].toUpperCase() : "?"}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name || ""}
      width={size}
      height={size}
      // 懒加载 + 异步解码：头像不阻塞首屏（详情页/列表页头像较多，可明显提升加载速度）
      loading="lazy"
      decoding="async"
      className={`mc-avatar ${className}`}
      style={{ width: size, height: size }}
      onError={() => setError(true)}
    />
  );
}
