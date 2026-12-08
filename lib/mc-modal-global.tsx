"use client";

/**
 * 全局模态弹窗工具
 *
 * 使用方式：
 *   import { mcAlert, mcConfirm } from "@/lib/mc-modal-global";
 *
 *   await mcAlert("提示信息");
 *   const ok = await mcConfirm("确定要删除吗？");
 *
 * 无需 React Context，在任何地方都可以直接调用。
 * 但要确保页面上挂载了 <GlobalModal /> 组件（已在 RootLayout 中挂载）。
 */

import { useState, useEffect } from "react";

// 全局状态（模块级单例）
type ModalState = {
  type: "alert" | "confirm";
  message: string;
  resolve: (value: boolean) => void;
} | null;

let modalState: ModalState = null;
let listeners: Array<() => void> = [];

function notify() {
  for (const fn of listeners) fn();
}

function setModal(s: ModalState) {
  modalState = s;
  notify();
}

export function mcAlert(message: string): Promise<void> {
  return new Promise((resolve) => {
    setModal({
      type: "alert",
      message,
      resolve: (value: boolean) => {
        setModal(null);
        resolve();
      },
    });
  });
}

export function mcConfirm(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    setModal({
      type: "confirm",
      message,
      resolve: (value: boolean) => {
        setModal(null);
        resolve(value);
      },
    });
  });
}

function subscribe(fn: () => void) {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((f) => f !== fn);
  };
}

function getModal() {
  return modalState;
}

function handleClose(result: boolean) {
  if (modalState) {
    modalState.resolve(result);
  }
}

// 全局 React 组件，需挂载在 RootLayout 中
export function GlobalModal() {
  const [state, setState] = useState<ModalState>(null);

  useEffect(() => {
    const unsub = subscribe(() => setState(getModal()));
    return unsub;
  }, []);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state]);

  if (!state) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
      onClick={() => state.type === "alert" && handleClose(true)}
    >
      <div
        className="mc-panel mx-4 w-full max-w-md p-6"
        style={{ background: "var(--mc-bg-panel)", borderColor: "var(--mc-text)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 mb-3">
          <span className="mc-title text-sm text-mc-text">
            {state.type === "alert" ? "💬 提示" : "❓ 确认操作"}
          </span>
        </div>

        <p className="text-sm text-mc-text-light leading-relaxed whitespace-pre-wrap">
          {state.message}
        </p>

        <div className="mt-5 flex justify-end gap-3">
          {state.type === "confirm" && (
            <button
              className="mc-btn mc-btn-stone text-xs"
              onClick={() => handleClose(false)}
              autoFocus
            >
              取消
            </button>
          )}
          <button
            className="mc-btn text-xs"
            onClick={() => handleClose(true)}
            autoFocus={state.type === "alert"}
            style={{ backgroundColor: state.type === "alert" ? "var(--mc-blue)" : "var(--mc-green)" }}
          >
            {state.type === "alert" ? "知道了" : "确定"}
          </button>
        </div>
      </div>
    </div>
  );
}
