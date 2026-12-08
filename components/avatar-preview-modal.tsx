"use client";

import { useState } from "react";
import { CloseOutlined } from "@ant-design/icons";

interface Props {
  /** 头像大图地址 */
  src: string;
  /** 玩家名（alt / 展示） */
  name: string;
  /** 是否显示"恢复默认头像"按钮（仅本人/管理员且已有自定义头像时） */
  showRestore?: boolean;
  /** 恢复默认头像：清除自定义头像，回到 LittleSkin 角色模型头像 */
  onRestore?: () => Promise<void> | void;
  onClose: () => void;
}

/**
 * 头像大图预览模态框
 * 点击头像弹出：像素放大预览 + 玩家名；本人/管理员可一键恢复 LittleSkin 角色模型头像。
 */
export function AvatarPreviewModal({ src, name, showRestore = false, onRestore, onClose }: Props) {
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState("");

  async function handleRestore() {
    if (!onRestore) return;
    setRestoring(true);
    setError("");
    try {
      await onRestore();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "恢复失败");
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ backgroundColor: "rgba(0,0,0,0.65)" }}
      onClick={onClose}
    >
      <div
        className="mc-panel mx-4 w-full max-w-xs p-6 text-center"
        style={{ background: "var(--mc-bg-panel)", borderColor: "var(--mc-text)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部：标题 + 关闭 */}
        <div className="mb-4 flex items-center justify-between">
          <span className="mc-title text-sm text-mc-text">🧑‍🚀 头像预览</span>
          <button
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center text-sm text-mc-text-light transition-colors hover:bg-mc-red hover:text-white"
            title="关闭"
          >
            <CloseOutlined />
          </button>
        </div>

        {/* 大图（像素放大 + 像素相框） */}
        <img
          src={src}
          alt={name}
          className="mc-avatar mx-auto"
          style={{ width: 224, height: 224, imageRendering: "pixelated" }}
          draggable={false}
        />
        <div className="mc-title mt-3 text-xs text-mc-text">{name}</div>

        {showRestore && (
          <button
            onClick={handleRestore}
            disabled={restoring}
            className="mc-btn mc-btn-stone mt-4 w-full text-xs"
          >
            {restoring ? "恢复中…" : "↺ 恢复 LittleSkin 角色模型头像"}
          </button>
        )}
        {error && <div className="mt-2 text-xs text-mc-red">{error}</div>}
      </div>
    </div>
  );
}
