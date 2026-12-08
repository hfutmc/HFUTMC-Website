"use client";

// 积分获取规则 — 静态说明页
// 规则内容由管理员维护，与积分发放逻辑保持一致：
// 注册 +30（api/auth/register）、报名活动 +10（api/events/[id]/register）、首次评论 +10（api/events/[id]/comments）
import { GoldOutlined } from "@ant-design/icons";

export default function PointsRulesPage() {
  const rules = [
    { emoji: "🪪", label: "首次注册", points: 30, desc: "注册 HFUT MC 官网账号，立即到账" },
    { emoji: "🎯", label: "每次报名活动", points: 10, desc: "报名任意社区活动（大型/小型/节日），每次报名到账" },
    { emoji: "💬", label: "首次评论", points: 10, desc: "在任意活动下发表第一条评论，一次性到账" },
  ];

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      {/* 标题区 */}
      <div className="mc-panel mb-6 p-6">
        <div className="flex items-center gap-4">
          <span className="text-4xl" aria-hidden><GoldOutlined /></span>
          <div>
            <h1 className="mc-title text-xl text-mc-text">积分获取规则</h1>
            <p className="mt-1 text-xs text-mc-text-light">
              参与社区活动即可获得积分，积分可在「积分市场」兑换奖品
            </p>
          </div>
        </div>
      </div>

      {/* 规则列表 */}
      <div className="space-y-3">
        {rules.map((r) => (
          <div key={r.label} className="mc-panel flex items-center gap-4 p-4">
            <span className="text-3xl" aria-hidden>{r.emoji}</span>
            <div className="flex-1">
              <div className="mc-title text-sm text-mc-text">{r.label}</div>
              <p className="mt-0.5 text-xs text-mc-text-light">{r.desc}</p>
            </div>
            <span
              className="mc-tag whitespace-nowrap text-xs"
              style={{ backgroundColor: "var(--mc-green)", color: "#fff" }}
            >
              <GoldOutlined /> +{r.points} 粒
            </span>
          </div>
        ))}
      </div>

      {/* 说明 */}
      <div
        className="mc-panel mt-6 p-4 text-xs leading-relaxed text-mc-text"
        style={{ background: "rgba(84,122,52,0.28)" }}
      >
        <div className="mc-title mb-1 text-xs text-mc-text">说明</div>
        1. 积分实时到账，可在头像菜单「💎 积分详情」查看收支记录。<br />
        2. 报名后取消再报名，仍按每次报名到账。<br />
        3. 管理员可在后台「积分管理」调整积分，记录同时写入流水。
      </div>
    </div>
  );
}
