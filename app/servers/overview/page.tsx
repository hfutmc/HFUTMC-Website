import Link from "next/link";
import { SERVER_TYPE_LABEL, type ServerType } from "@/types";
import { ServerStatus } from "@/components/server-status";
import { ServerCarousel } from "@/components/server-carousel";

const categories: { type: ServerType; href: string }[] = [
  { type: "main", href: "/servers/main" },
  { type: "long_term", href: "/servers/long-term" },
  { type: "short_term", href: "/servers/short-term" },
];

export default function ServerOverviewPage() {
  return (
    <div className="mx-auto max-w-[88rem] p-6">
      {/* 头部介绍 */}
      <div className="mc-panel mb-6 p-8">
        <div className="flex items-center gap-4">
          <span className="text-5xl">🥔</span>
          <div>
            <h1 className="mc-title text-2xl text-mc-text">服务器总览</h1>
            <p className="mt-1 text-xs text-mc-text-light">天逸运维 · 合工大 Minecraft 社区</p>
          </div>
        </div>
        <details className="site-disclosure mt-5">
          <summary>关于社区服务器</summary>
          <div className="mt-2 space-y-3 text-sm leading-relaxed text-mc-text-light">
            <p>天逸自 2022 年起维护合工大 Minecraft 社区的服务器。服群覆盖生存、创造、小游戏和校园复原等玩法。</p>
            <p>可通过下方轮播查看各分服的详情。</p>
          </div>
        </details>
      </div>

      <ServerStatus />

      <nav aria-label="服务器分类" className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {categories.map(({ type, href }) => (
          <Link key={type} href={href} className="mc-btn mc-btn-stone flex min-h-11 items-center justify-between">
            {SERVER_TYPE_LABEL[type]} <span aria-hidden="true">→</span>
          </Link>
        ))}
      </nav>

      {/* 分服玩法导览 */}
      <ServerCarousel />
    </div>
  );
}
