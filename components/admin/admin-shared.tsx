"use client";

import { useId } from "react";
import { createPortal } from "react-dom";

// 管理后台共用组件
import { CloseOutlined } from "@ant-design/icons";

export function LoadingBox() {
  return (
    <div className="mc-panel p-8 text-center">
      <span className="mc-title text-sm text-mc-text">
        加载中<span className="mc-loading-dot">.</span>
        <span className="mc-loading-dot" style={{ animationDelay: "0.2s" }}>.</span>
        <span className="mc-loading-dot" style={{ animationDelay: "0.4s" }}>.</span>
      </span>
    </div>
  );
}

export function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-3 py-2 text-left">
      <span className="mc-title text-xs text-white">{children}</span>
    </th>
  );
}

export function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3 py-2 align-middle">{children}</td>;
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const titleId = useId();

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.5)" }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="mc-panel max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto overscroll-contain p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="mc-title text-sm text-mc-text">{title}</h2>
          <button type="button" onClick={onClose} className="mc-btn mc-btn-stone flex h-8 w-8 items-center justify-center p-0 text-xs" title="关闭">
            <CloseOutlined />
          </button>
        </div>
        <div className="mc-divider mb-4" />
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("zh-CN", { hour12: false });
  } catch {
    return iso;
  }
}
