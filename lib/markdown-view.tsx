"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { PlayerChip } from "@/components/player-chip";

/**
 * 轻量 Markdown 渲染器（零依赖）
 *
 * 为什么不用 react-markdown：
 * - 项目离线/网络受限时 npm 安装不稳定，自写渲染器避免外部依赖
 * - 纯 React 元素输出（不做 dangerouslySetInnerHTML），文本自动转义，天然防 XSS
 *
 * 支持语法：
 * - 块级：标题 #~######、无序/有序列表、引用 >、代码块 ```、表格 |、分隔线 ---
 * - 行内：**加粗**、*斜体*、~~删除线~~、`行内代码`、[链接](url)
 * - 活动说明场景额外支持：@玩家名 提及（转为站内成员链接）
 */

const RE_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** 把 @玩家名（匹配注册成员）转为站内链接 Markdown 语法，规则与 MentionText 一致（长名优先、整段精确匹配） */
function mentionToMdLinks(text: string, memberNames: Set<string>): string {
  const names = [...memberNames]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(RE_SPECIAL, "\\$&"));
  if (names.length === 0) return text;
  const re = new RegExp(`(@(?:${names.join("|")}))`, "g");
  return text.replace(re, (m) => `[${m}](/members/${encodeURIComponent(m.slice(1))})`);
}

/** 校验链接协议：只放行站内路径 / 常见安全协议，拦截 javascript: 等注入 */
function safeHref(href: string): string {
  const h = href.trim();
  if (h.startsWith("/") || h.startsWith("#") || h.startsWith("mailto:") || /^https?:\/\//i.test(h)) return h;
  return "#";
}

const INLINE_RE = /(\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

/** 行内语法解析 → React 节点数组 */
function parseInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts = String(text).split(INLINE_RE);
  return parts.map((p, i) => {
    const key = `${keyPrefix}-${i}`;
    if (!p) return null;
    if (p.startsWith("**") && p.endsWith("**")) {
      return <strong key={key} className="font-bold text-mc-text">{p.slice(2, -2)}</strong>;
    }
    if (p.startsWith("~~") && p.endsWith("~~")) {
      return <del key={key} className="opacity-60">{p.slice(2, -2)}</del>;
    }
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
      return <code key={key} className="rounded px-1 py-0.5 text-[0.85em]" style={{ background: "rgba(10,18,6,0.35)" }}>{p.slice(1, -1)}</code>;
    }
    if (p.startsWith("*") && p.endsWith("*") && p.length > 2) {
      return <em key={key}>{p.slice(1, -1)}</em>;
    }
    const linkMatch = p.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (linkMatch) {
      const href = safeHref(linkMatch[2]);
      const label = linkMatch[1];
      // @玩家名 提及（由 mentionToMdLinks 转成的 /members/ 链接）：渲染为玩家资料组件（头像 + 名字）
      if (href.startsWith("/members/") && label.startsWith("@")) {
        return (
          <PlayerChip
            key={key}
            player={decodeURIComponent(href.slice("/members/".length))}
            size={20}
            nameClass="text-sm"
          />
        );
      }
      return (
        <Link
          key={key}
          href={href}
          className="mc-link"
          style={{ color: "var(--mc-green)", textDecoration: "underline" }}
        >
          {label}
        </Link>
      );
    }
    return <React.Fragment key={key}>{p}</React.Fragment>;
  });
}

interface MarkdownViewProps {
  text: string;
  memberNames?: Set<string>; // 注册成员名单：提供后 @玩家名 会渲染为站内成员链接
  className?: string;
}

/** Markdown 渲染组件 */
export function MarkdownView({ text, memberNames, className = "" }: MarkdownViewProps) {
  const content = useMemo(() => {
    // 先转 @提及，再按行解析块级语法
    const raw = memberNames && memberNames.size > 0 ? mentionToMdLinks(String(text || ""), memberNames) : String(text || "");
    return raw.split("\n");
  }, [text, memberNames]);

  const nodes: React.ReactNode[] = [];
  let codeBlock: string[] | null = null;
  let para: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: string[] = [];

  const flushPara = (lineIdx: number) => {
    if (para.length > 0) {
      nodes.push(
        <p key={`p-${lineIdx}`} className="my-1.5">{para.flatMap((l, i) => parseInline(l, `p-${lineIdx}-${i}`))}</p>
      );
      para = [];
    }
  };
  const flushList = (lineIdx: number) => {
    if (listType && listItems.length > 0) {
      const Tag = listType === "ul" ? "ul" : "ol";
      nodes.push(
        <Tag key={`${listType}-${lineIdx}`} className={`my-1.5 space-y-0.5 pl-5 ${listType === "ul" ? "list-disc" : "list-decimal"}`}>
          {listItems.map((li, i) => (
            <li key={i}>{parseInline(li, `${listType}-${lineIdx}-${i}`)}</li>
          ))}
        </Tag>
      );
    }
    listType = null;
    listItems = [];
  };

  let i = 0;
  while (i < content.length) {
    const line = content[i];

    // 代码块状态机
    if (codeBlock !== null) {
      if (/^```/.test(line)) {
        nodes.push(
          <pre key={`code-${i}`} className="my-1.5 overflow-x-auto rounded p-2 text-sm" style={{ background: "rgba(10,18,6,0.45)", border: "1px solid rgba(242,246,234,0.15)" }}>
            <code>{codeBlock.join("\n")}</code>
          </pre>
        );
        codeBlock = null;
      } else {
        codeBlock.push(line);
      }
      i++;
      continue;
    }
    const codeMatch = line.match(/^```(\w*)/);
    if (codeMatch) {
      flushPara(i); flushList(i);
      codeBlock = [];
      i++;
      continue;
    }

    // 表格：收集从当前行开始的连续 | 行（跳过 |---|---| 分隔行），一次渲染整块
    if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
      flushPara(i); flushList(i);
      const blockLines: string[] = [];
      while (i < content.length && content[i].trim().startsWith("|") && content[i].trim().endsWith("|")) {
        blockLines.push(content[i]);
        i++;
      }
      const rows = blockLines
        .map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()))
        .filter((r) => !(r.length > 0 && /^:?-{3,}:?$/.test(r[0])));
      if (rows.length > 0) {
        nodes.push(
          <table key={`table-${i}`} className="my-2 w-full border-collapse text-sm" style={{ border: "1px solid var(--mc-text)" }}>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) => (
                    <td key={ci} className="px-2 py-1" style={{ border: "1px solid var(--mc-text)", background: ri === 0 ? "rgba(10,18,6,0.25)" : undefined }}>
                      {parseInline(c, `t-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      }
      continue;
    }

    const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (hMatch) {
      flushPara(i); flushList(i);
      const level = hMatch[1].length;
      const sizes = ["text-lg", "text-base", "text-sm", "text-sm", "text-sm", "text-sm"];
      nodes.push(
        React.createElement(
          `h${level}` as any,
          { key: `h-${i}`, className: `mc-title my-2 ${sizes[level - 1]} text-mc-text` },
          parseInline(hMatch[2], `h-${i}`)
        )
      );
      i++;
      continue;
    }

    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushPara(i); flushList(i);
      nodes.push(
        <blockquote key={`q-${i}`} className="my-1.5 border-l-2 pl-2" style={{ borderColor: "var(--mc-green)", opacity: 0.85 }}>
          {parseInline(quoteMatch[1], `q-${i}`)}
        </blockquote>
      );
      i++;
      continue;
    }

    if (/^\s*---+\s*$/.test(line)) {
      flushPara(i); flushList(i);
      nodes.push(<hr key={`hr-${i}`} className="my-3 border-t-2" style={{ borderColor: "rgba(242,246,234,0.2)" }} />);
      i++;
      continue;
    }

    const ulMatch = line.match(/^\s*[-*]\s+(.*)$/);
    const olMatch = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ulMatch || olMatch) {
      flushPara(i);
      if (listType !== (ulMatch ? "ul" : "ol")) {
        flushList(i);
        listType = ulMatch ? "ul" : "ol";
      }
      listItems.push(ulMatch ? ulMatch[1] : olMatch![1]);
      i++;
      continue;
    }

    // 空行：结束当前段落/列表
    if (!line.trim()) {
      flushPara(i); flushList(i);
      i++;
      continue;
    }

    // 普通段落（多行累积为一个 <p>）
    flushList(i);
    para.push(line);
    i++;
  }

  flushPara(content.length); flushList(content.length);
  if (codeBlock !== null) {
    nodes.push(
      <pre key="code-end" className="my-1.5 overflow-x-auto rounded p-2 text-sm" style={{ background: "rgba(10,18,6,0.45)", border: "1px solid rgba(242,246,234,0.15)" }}>
        <code>{codeBlock.join("\n")}</code>
      </pre>
    );
  }

  return <div className={className}>{nodes}</div>;
}
