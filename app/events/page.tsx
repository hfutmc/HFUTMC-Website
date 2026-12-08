import Link from "next/link";
import type { CSSProperties } from "react";
import { MemberLink } from "@/components/member-link";

export const dynamic = "force-static";

const cards = [
  { title: "周常活动", href: "/weekly-events", desc: "固定刷新、轻松上车。每周都有一场值得期待的新玩法。", symbol: "⌁", accent: "#b4bd8e" },
  { title: "节日活动", href: "/festival-events", desc: "把节气与节日做成方块世界里限时开放的特别企划。", symbol: "✦", accent: "#e1bc85" },
  { title: "多校联谊", href: "/inter-school-events", desc: "跨越校区与服务器，和其他高校玩家一起创造新故事。", symbol: "∞", accent: "#aab8ac" },
  { title: "线下活动", href: "/offline-events", desc: "从屏幕走到现实，面基、聚会和属于社区的真实记忆。", symbol: "⌂", accent: "#d5a48e" },
  { title: "其他活动", href: "/other-events", desc: "无法被类型定义的实验玩法、突发企划与隐藏任务。", symbol: "◇", accent: "#c3adba" },
  { title: "活动投稿", href: "/event-submission", desc: "不只做参与者。提交你的点子，把下一场活动变成现实。", symbol: "+", accent: "#c0be93" },
] as const;

export default function EventsPage() {
  return (
    <main className="events-hub mx-auto max-w-[88rem] px-4 py-6 sm:px-6 sm:py-9">
      <section className="events-hub__hero">
        <div className="events-hub__hero-copy">
          <p className="events-hub__eyebrow"><span /> 社区活动</p>
          <h1><span>「合」你一起</span><br />活动集</h1>
          <p className="events-hub__lead">
            从每周固定局到跨校大企划，这里是所有公开活动的集合站。选一条路线，带上你的方块与好奇心出发。
          </p>
          <div className="events-hub__actions">
            <Link href="/weekly-events" className="mc-btn">浏览本周活动 →</Link>
            <Link href="/explore" className="mc-btn mc-btn-stone">搜索全部活动</Link>
            <Link href="/event-submission" className="mc-btn mc-btn-stone">发起一场活动</Link>
          </div>
        </div>
      </section>

      <div className="events-hub__section-head">
        <h2>按类别浏览</h2>
      </div>

      <section className="events-hub__grid">
        {cards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="events-hub-card"
            style={{ "--event-accent": card.accent } as CSSProperties}
          >
            <div className="events-hub-card__symbol" aria-hidden="true">{card.symbol}</div>
            <h2>{card.title}</h2>
            <p>{card.desc}</p>
            <div className="events-hub-card__enter"><span>查看活动</span><b aria-hidden="true">→</b></div>
          </Link>
        ))}
      </section>

      <footer className="events-hub__footer-note">
        <p>活动集由 <MemberLink player="MendelPeas" className="mc-link" /> 发起，也等待你的下一份创意。</p>
        <Link href="/prize-pool">查看积分市场 →</Link>
      </footer>
    </main>
  );
}
