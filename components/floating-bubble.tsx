"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { CloseOutlined } from "@ant-design/icons";
import { useWindowDrag } from "@/lib/use-window-drag";
import { useAuth } from "@/lib";
import { fetcher } from "@/lib/fetcher";
import {
  createGuestConversation,
  deleteGuestConversation,
  listGuestConversations,
} from "@/lib/chat-storage";
import type { ChatTarget } from "@/components/chat-window";

// ChatWindow 始终按需加载，减少首屏 JS
const ChatWindow = dynamic(() => import("@/components/chat-window").then((m) => ({ default: m.ChatWindow })), {
  ssr: false,
});

interface ChatWindowState {
  key: string;
  target: ChatTarget;
  title: string;
  focusRequest?: number;
}

interface HistoryItem {
  key: string;
  target: ChatTarget;
  title: string;
  subtitle: string;
}

const MAX_WINDOWS = 4;

// 悬浮气泡：看板娘 AI 问答 + 回到顶部 + 多窗口 + 对话记录
export function FloatingBubble() {
  const [showTop, setShowTop] = useState(false);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [docked, setDocked] = useState(false);
  const { user } = useAuth();

  // 已打开的窗口，数组顺序即层叠顺序（最后一个在最上层）
  const [windows, setWindows] = useState<ChatWindowState[]>([]);
  // 对话记录面板
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyDrag = useWindowDrag();
  const [opening, setOpening] = useState(false);
  const creating = useRef(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  // 各窗口当前消息条数：关闭时若为 0，顺带清掉空会话，避免留下垃圾记录
  const messageCounts = useRef<Record<string, number>>({});

  useEffect(() => {
    const footer = document.querySelector(".mc-site-footer");
    const slot = document.querySelector<HTMLElement>(".mc-footer-assistant-dock");
    const shortcuts = document.querySelector(".mobile-shortcuts");
    setDock(slot);
    let frame = 0;
    const syncPosition = () => {
      frame = 0;
      setShowTop(window.scrollY > 300);
      if (!footer || !slot) return;
      const shortcutsTop = shortcuts?.getBoundingClientRect().top || window.innerHeight;
      setDocked(footer.getBoundingClientRect().top < shortcutsTop);
    };
    const schedulePosition = () => {
      if (!frame) frame = window.requestAnimationFrame(syncPosition);
    };
    const resize = new ResizeObserver(schedulePosition);
    if (footer) resize.observe(footer);
    if (shortcuts) resize.observe(shortcuts);
    resize.observe(document.body);
    window.addEventListener("scroll", schedulePosition, { passive: true });
    window.addEventListener("resize", schedulePosition);
    syncPosition();
    return () => {
      window.removeEventListener("scroll", schedulePosition);
      window.removeEventListener("resize", schedulePosition);
      resize.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const focusWindow = useCallback((key: string, expand = false) => {
    setWindows((prev) => {
      const target = prev.find((w) => w.key === key);
      if (!target) return prev;
      if (!expand && prev.at(-1) === target) return prev;
      const next = expand ? { ...target, focusRequest: (target.focusRequest ?? 0) + 1 } : target;
      return [...prev.filter((w) => w.key !== key), next];
    });
  }, []);

  const addWindow = useCallback((win: ChatWindowState) => {
    setWindows((prev) => {
      const exists = prev.find((w) => w.key === win.key);
      if (exists) {
        return [...prev.filter((w) => w.key !== win.key), { ...exists, ...win }];
      }
      const next = [...prev, win];
      return next.length > MAX_WINDOWS ? next.slice(next.length - MAX_WINDOWS) : next;
    });
  }, []);

  const closeWindow = useCallback(
    (key: string) => {
      const win = windows.find((w) => w.key === key);
      // 一条消息都没发过就关掉 → 顺手删除空会话（服务端软删 / 本地移除）
      if (win && (messageCounts.current[key] || 0) === 0) {
        if (win.target.kind === "server") {
          void fetcher(`/api/ai/conversations/${win.target.id}`, { method: "DELETE" }).catch(() => {});
        } else {
          deleteGuestConversation(win.target.id);
        }
      }
      delete messageCounts.current[key];
      setWindows((prev) => prev.filter((w) => w.key !== key));
    },
    [windows],
  );

  /** 新建对话：登录用户建服务端会话，游客建本地会话 */
  const openNewConversation = useCallback(async () => {
    if (user) {
      try {
        const conv = await fetcher<{ id: number; title: string }>("/api/ai/conversations", {
          method: "POST",
          body: JSON.stringify({}),
        });
        addWindow({
          key: `server-${conv.id}`,
          target: { kind: "server", id: conv.id },
          title: conv.title,
        });
        return;
      } catch {
        // 服务端创建失败时退回本地会话，不阻断对话
      }
    }
    const conv = createGuestConversation();
    addWindow({
      key: `guest-${conv.id}`,
      target: { kind: "guest", id: conv.id },
      title: conv.title,
    });
  }, [user, addWindow]);

  /** 点气泡：没有窗口就新建，有窗口则聚焦最上层 */
  const handleToggle = () => {
    setHistoryOpen(false);
    const current = windows.at(-1);
    if (current) {
      focusWindow(current.key, true);
      return;
    }
    if (creating.current) return;
    creating.current = true;
    setOpening(true);
    void openNewConversation().finally(() => {
      creating.current = false;
      setOpening(false);
    });
  };

  /** 加载对话记录列表 */
  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      if (user) {
        const rows = await fetcher<Array<{ id: number; title: string; updated_at: string; message_count: number }>>(
          "/api/ai/conversations",
          { cache: "no-store" },
        );
        setHistoryItems(
          (rows || [])
            .filter((r) => (r.message_count || 0) > 0)
            .map((r) => ({
              key: `server-${r.id}`,
              target: { kind: "server" as const, id: r.id },
              title: r.title || "新对话",
              subtitle: `${r.message_count || 0} 条 · ${r.updated_at || ""}`,
            })),
        );
      } else {
        setHistoryItems(
          listGuestConversations()
            .filter((c) => c.messages.length > 0)
            .map((c) => ({
              key: `guest-${c.id}`,
              target: { kind: "guest" as const, id: c.id },
              title: c.title || "新对话",
              subtitle: `${c.messages.length} 条 · 本机保存`,
            })),
        );
      }
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [user]);

  const toggleHistory = () => {
    setHistoryOpen(!historyOpen);
    if (!historyOpen) void loadHistory();
  };

  const openHistoryItem = (item: HistoryItem) => {
    addWindow({ key: item.key, target: item.target, title: item.title });
    setHistoryOpen(false);
  };

  const removeHistoryItem = async (item: HistoryItem) => {
    try {
      if (item.target.kind === "server") {
        await fetcher(`/api/ai/conversations/${item.target.id}`, { method: "DELETE" });
      } else {
        deleteGuestConversation(item.target.id);
      }
    } catch {
      // 删除失败时仍刷新列表
    }
    closeWindow(item.key);
    void loadHistory();
  };

  const displayName = user?.littleskin_id || "游客";

  return (
    <>
      {/* 多窗口：每个窗口独立会话、独立位置 */}
      {windows.map((win, i) => (
        <ChatWindow
          key={win.key}
          userName={displayName}
          target={win.target}
          title={win.title}
          index={i}
          zIndex={52 + i}
          focusRequest={win.focusRequest}
          onClose={() => closeWindow(win.key)}
          onFocus={() => focusWindow(win.key)}
          onNewConversation={() => void openNewConversation()}
          onOpenHistory={toggleHistory}
          onMessagesChange={(count) => {
            messageCounts.current[win.key] = count;
          }}
          onTitleChange={(title) =>
            setWindows((prev) => prev.map((w) => (w.key === win.key ? { ...w, title } : w)))
          }
        />
      ))}

      {/* 对话记录面板 */}
      {historyOpen && (
        <div
          ref={historyDrag.panel}
          className="mc-panel fixed flex w-80 max-w-[calc(100vw-1rem)] flex-col overflow-hidden"
          style={{
            background: "var(--mc-bg-panel)",
            maxHeight: "60vh",
            ...(historyDrag.position
              ? { left: historyDrag.position.x, top: historyDrag.position.y }
              : { right: "1rem", bottom: "min(10rem, 25dvh)" }),
            // .mc-panel 自带 position: relative，这里显式覆盖为 fixed
            position: "fixed",
            // 记录面板始终盖在聊天窗之上
            zIndex: 53 + windows.length,
          }}
        >
          <div className="flex cursor-grab touch-none select-none items-center justify-between gap-2 border-b-2 border-mc-text/20 px-3 py-1.5" {...historyDrag.handle}>
            <span className="mc-title text-xs text-mc-text">对话记录</span>
            <button
              onClick={() => void openNewConversation()}
              className="text-xs text-mc-text-light hover:text-mc-green"
              title="新建对话"
            >
              ＋ 新对话
            </button>
            <button type="button" aria-label="关闭对话记录" onClick={() => setHistoryOpen(false)}>
              <CloseOutlined />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-2">
            {historyLoading && (
              <div className="px-2 py-1 text-xs text-mc-text-light">加载中...</div>
            )}
            {!historyLoading && historyItems.length === 0 && (
              <div className="px-2 py-2 text-xs leading-relaxed text-mc-text-light">
                还没有对话记录，点「＋ 新对话」开始吧。
              </div>
            )}
            {historyItems.map((item) => (
              <div
                key={item.key}
                className="mb-1 flex items-center gap-2 border border-mc-text/20 px-2 py-1.5 hover:border-mc-green"
                style={{ background: "var(--mc-bg)" }}
              >
                <button
                  onClick={() => openHistoryItem(item)}
                  className="flex min-w-0 flex-1 flex-col items-start text-left"
                >
                  <span className="w-full truncate text-xs text-mc-text">{item.title}</span>
                  <span className="w-full truncate text-xs text-mc-text-light">{item.subtitle}</span>
                </button>
                <button
                  onClick={() => void removeHistoryItem(item)}
                  className="shrink-0 text-xs text-mc-text-light hover:text-mc-red"
                  title="删除这条记录"
                >
                  删除
                </button>
              </div>
            ))}
          </div>

          {!user && (
            <div className="border-t border-mc-text/20 px-3 py-1.5 text-xs leading-relaxed text-mc-text-light">
              游客记录只保存在当前浏览器，登录后可跨设备同步。
            </div>
          )}
        </div>
      )}

      {dock && createPortal(
      <div data-docked={docked} className="mc-floating-assistant fixed right-6 z-[58] flex flex-col items-end gap-3">
        {/* 回到顶部 */}
        {showTop && (
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="mc-assistant-top mc-btn mc-btn-dark flex h-14 w-14 items-center justify-center p-0 text-3xl"
            title="回到顶部"
          >
            ↑
          </button>
        )}

        {/* 看板娘（冰糖）AI 问答 */}
        <button
          onClick={handleToggle}
          type="button"
          className="mc-btn mc-btn-dark flex min-h-11 items-center gap-1.5 px-2.5 py-1.5 text-left"
          aria-busy={opening}
        >
          <img
            src="/imgs/ui/bingtang-128.webp"
            decoding="async"
            alt=""
            width={28}
            height={28}
            className="size-7 shrink-0 object-contain"
          />
          <span className="text-[.8125rem] leading-tight">{opening ? "正在打开冰糖…" : "冰糖 · AI 问答助手"}</span>
        </button>
      </div>, dock)}
    </>
  );
}
