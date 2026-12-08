"use client";

import { useState, useRef, useEffect } from "react";
import { fetcher } from "@/lib";

/** 注册成员名单（@补齐候选）——模块级缓存，全局多处编辑器共用，只请求一次 */
let cachedMembers: string[] | null = null;
let membersLoading = false;

function getMembers(): Promise<string[]> {
  if (cachedMembers) return Promise.resolve(cachedMembers);
  if (membersLoading) return new Promise((resolve) => {
    const t = setInterval(() => {
      if (cachedMembers) { clearInterval(t); resolve(cachedMembers); }
    }, 100);
  });
  membersLoading = true;
  return fetcher<{ items: { minecraft_username: string; littleskin_id: string }[] }>("/api/members?page=1&page_size=200")
    .then((d) => {
      cachedMembers = (d.items || []).map((m) => m.minecraft_username || m.littleskin_id).filter(Boolean);
      return cachedMembers;
    })
    .catch(() => {
      cachedMembers = [];
      return cachedMembers;
    })
    .finally(() => { membersLoading = false; });
}

/**
 * 提及编辑器（textarea）：输入 @ 自动弹出注册用户补齐列表
 * - 选择用户后插入 "@玩家名 "（纯文本存储，渲染时由 MentionText 解析为玩家资料组件）
 * - 未选择时保持普通文本
 */
export function MentionEditor({
  value,
  onChange,
  placeholder = "",
  minHeight = 60,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  minHeight?: number;
  className?: string;
}) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [members, setMembers] = useState<string[]>([]);
  // 提及弹层状态：keyword = @ 后正在输入的片段；listTop 为弹层垂直位置
  const [mention, setMention] = useState<{ keyword: string; pos: { top: number; left: number } } | null>(null);

  // 加载注册成员名单（@补齐候选，一次加载）
  useEffect(() => {
    getMembers().then((list) => setMembers(list));
  }, []);

  // 在 textarea 上监听输入，检测光标前是否为 @片段
  function handleInput() {
    const ta = taRef.current;
    if (!ta) return;
    const selStart = ta.selectionStart;
    const before = ta.value.slice(0, selStart);
    const m = before.match(/@([\u4e00-\u9fa5A-Za-z0-9_\-]*)$/);
    if (m) {
      // 计算弹层位置（位于光标附近，简单用 textarea 左上角 + 相对行内偏移）
      const lines = before.split("\n");
      const line = lines.length - 1;
      const col = lines[line].length;
      const lineHeight = 20;
      const top = Math.min(line * lineHeight + 26, 120);
      setMention({ keyword: m[1], pos: { top, left: Math.min(col * 8, 180) } });
    } else {
      setMention(null);
    }
  }

  // 选择候选用户：替换 @片段 为 "@名字 "
  function pick(name: string) {
    const ta = taRef.current;
    if (!ta || !mention) return;
    const selStart = ta.selectionStart;
    const before = ta.value.slice(0, selStart);
    const m = before.match(/@([\u4e00-\u9fa5A-Za-z0-9_\-]*)$/);
    if (m) {
      const cutAt = selStart - m[0].length;
      const next = ta.value.slice(selStart);
      const updated = ta.value.slice(0, cutAt) + "@" + name + " " + next;
      onChange(updated);
      // 移动光标到插入内容之后
      requestAnimationFrame(() => {
        if (taRef.current) {
          taRef.current.focus();
          const pos = cutAt + name.length + 2;
          taRef.current.setSelectionRange(pos, pos);
        }
      });
    }
    setMention(null);
  }

  // 候选过滤：前缀匹配，去重，限制 8 个
  const keyword = (mention?.keyword || "").toLowerCase();
  const candidates = mention
    ? members.filter((n, i, arr) => arr.indexOf(n) === i && n.toLowerCase().includes(keyword)).slice(0, 8)
    : [];

  return (
    <div className={`relative ${className}`}>
      <textarea
        ref={taRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onInput={handleInput}
        onBlur={() => setTimeout(() => setMention(null), 150)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setMention(null);
          if (e.key === "Enter" && candidates.length > 0) {
            e.preventDefault();
            pick(candidates[0]);
          }
        }}
        className="mc-panel w-full border-2 p-2 text-sm text-mc-text outline-none"
        style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff", minHeight }}
        placeholder={placeholder}
      />

      {/* @补齐浮层 */}
      {mention && candidates.length > 0 && (
        <div
          className="mc-panel absolute z-[70] w-56 overflow-hidden p-1 shadow-lg"
          style={{ top: mention.pos.top, left: mention.pos.left, background: "#fff", border: "2px solid var(--mc-text)" }}
        >
          <div className="border-b border-mc-text/20 px-2 py-1 text-xs text-mc-text-light">
            选择要提及的玩家
          </div>
          {candidates.map((n) => (
            <button
              key={n}
              type="button"
              className="block w-full truncate px-2 py-1.5 text-left text-xs text-mc-text transition-colors hover:bg-mc-green-light/50"
              onMouseDown={(e) => { e.preventDefault(); pick(n); }}
            >
              @{n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
