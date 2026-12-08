import Link from "next/link";

/**
 * 成员资料链接组件
 * 传入玩家标识（数字 ID / LittleSkin 角色名 / 原版 ID），统一生成 /members/{标识} 链接。
 * 站内外引用玩家资料时用这个组件，保证链接格式一致。
 */
export function MemberLink({
  player,
  children,
  className,
  ...rest
}: {
  /** 玩家标识：数字 ID、LittleSkin 角色名或原版 ID */
  player: string | number;
  children?: React.ReactNode;
  className?: string;
} & Omit<React.ComponentProps<typeof Link>, "href">) {
  return (
    <Link href={`/members/${player}`} className={className} {...rest}>
      {/* 不传内容时默认显示玩家标识，保证链接可点击 */}
      {children ?? player}
    </Link>
  );
}
