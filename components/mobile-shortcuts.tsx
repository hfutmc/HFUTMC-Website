"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CompassOutlined, HomeOutlined, TeamOutlined, TrophyOutlined } from "@ant-design/icons";
import { useLanguage } from "@/components/language-provider";

const items = [
  { href: "/hfutmc", zh: "首页", en: "Home", icon: HomeOutlined },
  { href: "/explore", zh: "活动", en: "Events", icon: CompassOutlined },
  { href: "/members", zh: "成员", en: "Members", icon: TeamOutlined },
  { href: "/prize-pool", zh: "市场", en: "Rewards", icon: TrophyOutlined },
];

export function MobileShortcuts() {
  const path = usePathname();
  const { language } = useLanguage();
  if (path === "/admin" || path.startsWith("/admin/")) return null;
  const english = language !== "zh-CN";

  return (
    <nav className="mobile-shortcuts" aria-label={english ? "Quick links" : "手机快捷入口"}>
      {items.map(({ href, zh, en, icon: Icon }) => {
        const current = path === href || path.startsWith(href + "/")
          || (href === "/explore" && /^(?:\/events|\/(weekly|festival|inter-school|offline|other)-events)(?:\/|$)/.test(path));
        return (
          <Link key={href} href={href} aria-current={path === href ? "page" : current ? "location" : undefined}>
            <Icon aria-hidden="true" />
            <span>{english ? en : zh}</span>
          </Link>
        );
      })}
    </nav>
  );
}
