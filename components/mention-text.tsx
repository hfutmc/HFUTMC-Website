"use client";

import { useMemo } from "react";
import { PlayerChip } from "@/components/player-chip";

/**
 * 富文本提及渲染：把文本中的 @玩家名（匹配注册成员）解析成玩家资料组件（头像+名字，点击跳转）
 * - 只匹配成员名单里的真实玩家名（按名字长度从长到短，精确匹配整段名字），
 *   因此 "@y5412007你好" 会只把 @y5412007 渲染成组件、后面的"你好"保持纯文本，
 *   而不会因为贪婪匹配把整串当成一个名字导致不生效
 * - 未匹配注册成员的名字保持纯文本原样显示
 */
const RE_SPECIAL = /[.*+?^${}()|[\]\\]/g;

export function MentionText({
  text,
  memberNames,
  size = 18,
}: {
  text: string;
  memberNames: Set<string>;
  size?: number;
}) {
  // 用真实成员名构造匹配正则：`@(?:成员A|成员B|...)`，长度长的优先，避免短名截断长名
  const mentionRe = useMemo(() => {
    const names = [...memberNames]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .map((n) => n.replace(RE_SPECIAL, "\\$&"));
    if (names.length === 0) return null;
    return new RegExp(`(@(?:${names.join("|")}))`, "g");
  }, [memberNames]);

  if (!text) return null;
  if (!mentionRe) return <>{text}</>;

  // 带捕获组的 split 会把 @名字 片段保留在结果里，据此识别并渲染成玩家组件
  // 注意：文本以 @ 开头但没匹配到任何成员时，split 会返回整段文本，
  // 必须用 memberNames 精确校验，否则整句会被误当成玩家名去请求头像。
  const parts = text.split(mentionRe);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("@") && memberNames.has(p.slice(1))) {
          return <PlayerChip key={i} player={p.slice(1)} size={size} nameStyle={{ color: "var(--mc-text)" }} />;
        }
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}
