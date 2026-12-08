import type { DatabaseSync } from "node:sqlite";
import { execute, queryAll } from "./db";

export const ONBOARDING_STEPS = [
  {
    key: "profile",
    title: "完善玩家档案",
    description: "填写正版角色名、QQ 号，并至少选择一个身份组",
    reward: 20,
    href: "profile",
  },
  {
    key: "avatar",
    title: "更换自定义头像",
    description: "上传并裁剪一张你喜欢的头像",
    reward: 15,
    href: "avatar",
  },
  {
    key: "registration",
    title: "报名一次活动",
    description: "选择感兴趣的活动完成报名",
    reward: 20,
    href: "/weekly-events",
  },
  {
    key: "redemption",
    title: "完成一次积分兑换",
    description: "前往积分市场，用积分兑换一份奖励",
    reward: 25,
    href: "/prize-pool",
  },
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number]["key"];

export interface OnboardingState {
  enabled: boolean;
  complete: boolean;
  completedCount: number;
  totalCount: number;
  totalReward: number;
  steps: Array<(typeof ONBOARDING_STEPS)[number] & {
    completed: boolean;
    completed_at: string | null;
    points_awarded: number;
  }>;
}

/** 仅为新注册用户创建引导；老用户不会被突然补发积分。 */
export function enrollOnboarding(db: DatabaseSync, userId: number) {
  const stmt = db.prepare(
    "INSERT OR IGNORE INTO onboarding_progress (user_id, step_key) VALUES (?, ?)",
  );
  for (const step of ONBOARDING_STEPS) stmt.run(userId, step.key);
}

/** 原子完成一个步骤并结算一次奖励；重复调用不会重复加分或重复流水。 */
export function completeOnboardingStep(
  db: DatabaseSync,
  userId: number,
  stepKey: OnboardingStepKey,
): number {
  const step = ONBOARDING_STEPS.find((item) => item.key === stepKey);
  if (!step) return 0;

  const changed = execute(
    db,
    `UPDATE onboarding_progress
     SET completed_at = CURRENT_TIMESTAMP, points_awarded = ?
     WHERE user_id = ? AND step_key = ? AND completed_at IS NULL`,
    [step.reward, userId, stepKey],
  );
  if (changed === 0) return 0;

  execute(db, "UPDATE profiles SET points = points + ? WHERE user_id = ?", [step.reward, userId]);
  execute(
    db,
    "INSERT INTO points_log (user_id, points, type, reason) VALUES (?, ?, 'earn', ?)",
    [userId, step.reward, `新手引导：${step.title}`],
  );
  return step.reward;
}

export function getOnboardingState(db: DatabaseSync, userId: number): OnboardingState {
  const rows = queryAll(
    db,
    "SELECT step_key, completed_at, points_awarded FROM onboarding_progress WHERE user_id = ?",
    [userId],
  );
  const rowMap = new Map(rows.map((row) => [String(row.step_key), row]));
  const enabled = rows.length > 0;
  const steps = ONBOARDING_STEPS.map((step) => {
    const row = rowMap.get(step.key);
    return {
      ...step,
      completed: !!row?.completed_at,
      completed_at: row?.completed_at || null,
      points_awarded: Number(row?.points_awarded || 0),
    };
  });
  const completedCount = enabled ? steps.filter((step) => step.completed).length : 0;

  return {
    enabled,
    complete: enabled && completedCount === steps.length,
    completedCount,
    totalCount: steps.length,
    totalReward: ONBOARDING_STEPS.reduce((sum, step) => sum + step.reward, 0),
    steps,
  };
}

