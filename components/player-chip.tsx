import Link from "next/link";
import type { CSSProperties } from "react";
import { Avatar } from "@/components/avatar";
import { getAvatarUrl } from "@/lib/avatar";

/**
 * 玩家资料组件：头像 + 名字，点击跳转成员资料页（/members/{标识}）。
 * 玩家标识为空 / "未知" 时显示占位符，不生成无效链接。
 */
export function PlayerChip({
  player,
  size = 22,
  nameClass = "text-xs",
  className = "",
  nameStyle,
  linkable = true,
}: {
  /** 玩家标识：LittleSkin 角色名 / 原版 ID / 数字 ID */
  player: string | number;
  /** 头像像素尺寸 */
  size?: number;
  /** 名字文字字号 */
  nameClass?: string;
  className?: string;
  /** 名字内联样式（用于覆盖默认深色文字，例如深色背景卡片上改亮色） */
  nameStyle?: CSSProperties;
  /** 是否渲染为可点击链接；嵌套在卡片外层 Link 内时必须传 false（HTML 禁止 <a> 嵌套 <a>） */
  linkable?: boolean;
}) {
  const name = String(player ?? "").trim();
  if (!name || name === "—" || name === "未知") {
    return <span className="text-xs text-mc-text-light">—</span>;
  }
  if (!linkable) {
    return (
      <span className={`inline-flex items-center gap-1.5 align-middle ${className}`} title={`${name}`}>
        <Avatar src={getAvatarUrl(name, size)} name={name} size={size} className="shrink-0" />
        <span className={`mc-title ${nameClass} max-w-40 truncate`} style={nameStyle}>
          {name}
        </span>
      </span>
    );
  }
  return (
    <Link
      href={`/members/${encodeURIComponent(name)}`}
      className={`inline-flex items-center gap-1.5 align-middle transition-colors hover:text-mc-green-dark ${className}`}
      title={`查看 ${name} 的资料`}
    >
      <Avatar src={getAvatarUrl(name, size)} name={name} size={size} className="shrink-0" />
      {/* max-w-40 truncate：长名字单行截断显示省略号，避免在窄卡片里换行成两段（如 WHITE / TRAVELLER）；悬停 Link 可见全名 */}
      <span className={`mc-title ${nameClass} max-w-40 truncate`} style={nameStyle}>
        {name}
      </span>
    </Link>
  );
}
