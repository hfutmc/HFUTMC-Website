import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, lastId, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser, AuthError } from "@/lib/api-auth";
import { completeOnboardingStep } from "@/lib/onboarding";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// POST /api/prizes/buy — 用户用积分兑换奖品
export async function POST(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    const b = await body(req);
    const prize_id = b.prize_id;

    if (!prize_id) return err("奖品ID不能为空");

    // 1. 查询奖品
    const prize = queryOne(
      db,
      "SELECT * FROM prize_inventory WHERE id = ? AND deleted_at IS NULL",
      [prize_id]
    );
    if (!prize) return err("奖品不存在", 404);
    if (prize.remaining_quantity <= 0) return err("奖品库存不足");
    if (!prize.points_price || prize.points_price <= 0) return err("该奖品暂不支持积分兑换");

    // 2. 查询用户积分
    const profile = queryOne(db, "SELECT points FROM profiles WHERE user_id = ?", [user.user_id]);
    const balance = profile?.points || 0;
    if (balance < prize.points_price) return err("积分不足，还差 " + (prize.points_price - balance) + " 积分");

    // 3. 如果是 CDK 类型，选取未使用的兑换码
    let claimed_code = "";
    if (prize.type === "digital" && prize.cdk_codes) {
      let codes: string[];
      try { codes = JSON.parse(prize.cdk_codes as string); } catch { codes = []; }
      if (Array.isArray(codes) && codes.length > 0) {
        const usedRows = queryAll(
          db,
          "SELECT claimed_code FROM prize_claims WHERE prize_id = ? AND claimed_code != '' AND deleted_at IS NULL",
          [prize_id]
        );
        const usedCodes = new Set(usedRows.map((r: any) => r.claimed_code));
        const available = codes.find((c: string) => !usedCodes.has(c));
        if (available) claimed_code = available;
      }
    }

    // 4. 扣积分 + 创建领取记录 + 减库存（在一笔事务内）
    execute(db, "UPDATE profiles SET points = points - ? WHERE user_id = ?", [prize.points_price, user.user_id]);
    execute(db,
      `INSERT INTO prize_claims (user_id, prize_id, claimed_code, points_cost) VALUES (?, ?, ?, ?)`,
      [user.user_id, prize_id, claimed_code, prize.points_price]
    );
    const claimId = lastId(db);
    execute(db,
      "UPDATE prize_inventory SET remaining_quantity = remaining_quantity - 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [prize_id]
    );

    // 5. 记录积分流水
    execute(db,
      `INSERT INTO points_log (user_id, points, type, reason, claim_id) VALUES (?, ?, 'spend', ?, ?)`,
      [user.user_id, -prize.points_price, "兑换：" + prize.name, claimId]
    );
    const onboardingReward = completeOnboardingStep(db, user.user_id, "redemption");
    saveDbSync();

    return ok({
      message: "兑换成功",
      claim: {
        id: claimId,
        prize_id,
        prize_name: prize.name,
        claimed_code,
        points_spent: prize.points_price,
        remaining_balance: balance - prize.points_price + onboardingReward,
        onboarding_reward: onboardingReward,
      },
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "兑换失败");
  }
}
