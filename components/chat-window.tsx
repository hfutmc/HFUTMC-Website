"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { CheckOutlined, CloseOutlined } from "@ant-design/icons";
import { useWindowDrag } from "@/lib/use-window-drag";
import { fetcher } from "@/lib/fetcher";
import {
  getGuestConversation,
  saveGuestConversation,
  type ChatMessage,
} from "@/lib/chat-storage";

/** 把 AI 返回的 Markdown 字符串转为纯文本（去掉 **、#、` 等语法符号） */
function mdToPlain(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/^```\w*$/gm, "").trim()) // 代码块：只去围栏
    .replace(/`([^`]+)`/g, "$1") // 行内代码
    .replace(/^#{1,6}\s+/gm, "") // 标题 #
    .replace(/\*\*([^*]+)\*\*/g, "$1") // 粗体 **
    .replace(/\*([^*\n]+)\*/g, "$1") // 斜体 *
    .replace(/^>\s?/gm, "") // 引用 >
    .replace(/^\s*[-*+]\s+/gm, "• ") // 无序列表
    .replace(/^\s*\d+\.\s+/gm, "") // 有序列表
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // 图片 ![]()
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // 链接 []()
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 会话来源：登录用户走后端会话，游客走本地存储 */
export type ChatTarget =
  | { kind: "server"; id: number }
  | { kind: "guest"; id: string };

interface Props {
  userName: string;
  target: ChatTarget;
  title: string;
  /** 新建窗口时的级联偏移序号，避免多个窗口完全重叠 */
  index?: number;
  zIndex?: number;
  focusRequest?: number;
  onClose: () => void;
  onFocus?: () => void;
  onTitleChange?: (title: string) => void;
  onNewConversation?: () => void;
  onOpenHistory?: () => void;
  /** 消息条数变化（关闭空会话时用于清理，避免留下空记录） */
  onMessagesChange?: (count: number) => void;
}

// 最小 / 最大尺寸
const MIN_W = 280;
const MIN_H = 240;
const MAX_W = 600;
const MAX_H = 600;

export function ChatWindow({
  userName,
  target,
  title,
  index = 0,
  zIndex = 50,
  focusRequest = 0,
  onClose,
  onFocus,
  onTitleChange,
  onNewConversation,
  onOpenHistory,
  onMessagesChange,
}: Props) {
  // 位置和尺寸 — 默认右下角，多窗口按序号向左上错开
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [posInit, setPosInit] = useState(false);
  const [size, setSize] = useState({ w: MIN_W, h: MIN_H });
  const [minimized, setMinimized] = useState(false);
  const drag = useWindowDrag();

  useEffect(() => {
    if (focusRequest) setMinimized(false);
  }, [focusRequest]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // 最近被复制成功的消息索引（用于按钮反馈）
  const [copied, setCopied] = useState(-1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const targetKind = target.kind;
  const targetId = target.id;

  // 用 ref 持有最新回调，避免把它加进加载历史的 effect 依赖导致重复请求
  const msgChangeRef = useRef(onMessagesChange);
  useEffect(() => {
    msgChangeRef.current = onMessagesChange;
  });

  // 初始位置计算（client-only）：多个窗口横向并排，放不下再向上叠一层
  useEffect(() => {
    if (!posInit) {
      const margin = 12;
      const gap = 12;
      const avail = Math.max(MIN_W, window.innerWidth - margin * 2);
      const perRow = Math.max(1, Math.floor((avail + gap) / (MIN_W + gap)));
      const col = index % perRow;
      const row = Math.floor(index / perRow);
      setPos({
        x: Math.max(margin, window.innerWidth - margin - MIN_W - col * (MIN_W + gap)),
        y: Math.max(margin, window.innerHeight - MIN_H - 100 - row * (MIN_H + gap)),
      });
      setPosInit(true);
    }
  }, [posInit, index]);

  // 读取历史消息
  useEffect(() => {
    let cancelled = false;
    setLoadingHistory(true);
    (async () => {
      let loaded: ChatMessage[] = [];
      if (targetKind === "server") {
        try {
          const data = await fetcher<{ messages: Array<{ role: string; content: string }> }>(
            `/api/ai/conversations/${targetId}`,
          );
          loaded = (data.messages || []).map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.content,
          }));
        } catch {
          // 读取失败按空会话处理
        }
      } else {
        loaded = getGuestConversation(String(targetId))?.messages || [];
      }
      if (!cancelled) {
        setMessages(loaded);
        setLoadingHistory(false);
        msgChangeRef.current?.(loaded.length);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [targetKind, targetId]);

  // 调整大小状态
  const resizing = useRef(false);
  const resizeStart = useRef({ x: 0, y: 0, pw: 0, ph: 0 });

  // 复制回答到剪贴板
  async function copyText(content: string, index: number) {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(index);
      setTimeout(() => setCopied(-1), 1500);
    } catch {
      // 剪贴板权限被拒时忽略
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loadingHistory]);

  // 调整大小
  const onResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    resizing.current = true;
    resizeStart.current = { x: e.clientX, y: e.clientY, pw: size.w, ph: size.h };
    e.preventDefault();
  }, [size]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (resizing.current) {
        const dw = e.clientX - resizeStart.current.x;
        const dh = e.clientY - resizeStart.current.y;
        setSize({
          w: Math.min(MAX_W, Math.max(MIN_W, resizeStart.current.pw + dw)),
          h: Math.min(MAX_H, Math.max(MIN_H, resizeStart.current.ph + dh)),
        });
      }
    };
    const onUp = () => {
      resizing.current = false;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  async function send() {
    const text = input.trim();
    if (!text || loading) return;

    const newMessages: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    try {
      const data = await fetcher<{ reply: string }>(
        "/api/ai/chat",
        {
          method: "POST",
          body: JSON.stringify({
            messages: newMessages,
            // 登录用户带上会话 id，后端会把本轮问答写入会话
            conversation_id: targetKind === "server" ? targetId : undefined,
          }),
        },
        // AI 链路包含知识库检索 + 多轮工具调用，默认 8 秒超时不够
        { timeoutMs: 90_000 },
      );

      const withReply: ChatMessage[] = [
        ...newMessages,
        { role: "assistant", content: data.reply },
      ];
      setMessages(withReply);
      msgChangeRef.current?.(withReply.length);

      // 首轮问题自动作为会话标题
      if (title === "新对话") {
        onTitleChange?.(text.slice(0, 20));
      }

      // 游客：把整轮对话写回 localStorage
      if (targetKind === "guest") {
        saveGuestConversation({
          id: String(targetId),
          title: title === "新对话" ? text.slice(0, 20) : title,
          updatedAt: Date.now(),
          messages: withReply,
        });
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: err instanceof Error ? `抱歉，出错了：${err.message}` : "网络好像不太稳定，请稍后再试~",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  const greeting: ChatMessage = {
    role: "assistant",
    content: `你好 ${userName}！我是冰糖，有什么可以帮你的吗？`,
  };
  const visibleMessages = messages.length > 0 ? messages : [greeting];

  return (
    <div
      ref={drag.panel}
      className="mc-panel flex max-h-[calc(100dvh-1rem)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden"
      style={{
        width: minimized ? MIN_W : size.w,
        height: minimized ? "auto" : size.h,
        background: "var(--mc-bg-panel)",
        position: "fixed",
        left: drag.position?.x ?? (posInit ? pos.x : -9999),
        top: drag.position?.y ?? (posInit ? pos.y : -9999),
        zIndex,
        resize: "none",
      }}
      onPointerDown={() => onFocus?.()}
    >
      {/* 标题栏 — 拖拽手柄 */}
      <div
        className="flex items-center justify-between gap-2 border-b-2 border-mc-text/20 px-3 py-1.5"
        style={{ cursor: "grab", touchAction: "none" }}
        {...drag.handle}
      >
        <span
          className="mc-title truncate text-xs text-mc-text select-none"
          title={title}
        >
          {title}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {onNewConversation && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNewConversation();
              }}
              className="px-1 text-xs text-mc-text-light hover:text-mc-green"
              title="新建对话"
            >
              ＋
            </button>
          )}
          {onOpenHistory && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenHistory();
              }}
              className="px-1 text-xs text-mc-text-light hover:text-mc-green"
              title="对话记录"
              aria-label="对话记录"
            >
              记录
            </button>
          )}
          <button
            onClick={() => setMinimized((v) => !v)}
            className="px-1 text-xs text-mc-text-light hover:text-mc-text"
            title={minimized ? "展开" : "收起"}
          >
            {minimized ? "□" : "—"}
          </button>
          <button onClick={onClose} className="px-1 text-xs text-mc-text-light hover:text-mc-red" title="关闭">
            <CloseOutlined />
          </button>
        </div>
      </div>

      {/* 消息列表（收起时隐藏） */}
      {!minimized && (
        <>
          <div className="flex-1 overflow-y-auto px-3 py-2">
            {loadingHistory && (
              <div className="mb-2 text-xs text-mc-text-light">正在读取对话记录...</div>
            )}
            {visibleMessages.map((msg, i) => (
              <div
                key={i}
                className={`mb-2 flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div className={`max-w-[85%] ${msg.role === "assistant" ? "flex flex-col items-start" : ""}`}>
                  <div
                    className="whitespace-pre-wrap break-words px-3 py-2 text-sm leading-relaxed"
                    style={
                      msg.role === "user"
                        ? {
                            backgroundColor: "#3f6b28",
                            color: "#ffffff",
                            border: "1px solid #2f5220",
                          }
                        : {
                            backgroundColor: "#f4f7ea",
                            color: "#25331a",
                            border: "1px solid rgba(42, 58, 26, 0.28)",
                          }
                    }
                  >
                    {msg.role === "assistant" ? mdToPlain(msg.content) : msg.content}
                  </div>
                  {msg.role === "assistant" && (
                    <button
                      onClick={() => copyText(mdToPlain(msg.content), i)}
                      className="mt-0.5 pl-1 text-xs text-mc-text-light/60 transition-colors hover:text-mc-text"
                      title="复制回答"
                    >
                      {copied === i ? (<><CheckOutlined /> 已复制</>) : "⧉ 复制"}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="mb-2 flex justify-start">
                <div
                  className="px-3 py-2 text-sm"
                  style={{
                    backgroundColor: "#f4f7ea",
                    color: "#25331a",
                    border: "1px solid rgba(42, 58, 26, 0.28)",
                  }}
                >
                  冰糖正在思考...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* 输入栏 */}
          <div className="flex border-t border-mc-text/20">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              placeholder="问冰糖任何问题..."
              maxLength={1000}
              className="flex-1 border-none bg-transparent px-3 py-2 text-sm text-mc-text outline-none placeholder:text-mc-text-light/50"
            />
            <button
              onClick={send}
              disabled={loading || !input.trim()}
              className="px-4 py-2 text-xl transition-colors hover:opacity-80 disabled:opacity-40"
              title="发送"
            >
              ▶
            </button>
          </div>

          {/* 右下角 resize 手柄 */}
          <div
            className="absolute bottom-0 right-0 z-10 h-4 w-4 cursor-se-resize"
            style={{
              borderRight: "3px solid var(--mc-stone-dark)",
              borderBottom: "3px solid var(--mc-stone-dark)",
            }}
            onMouseDown={onResizeMouseDown}
          />
        </>
      )}
    </div>
  );
}
