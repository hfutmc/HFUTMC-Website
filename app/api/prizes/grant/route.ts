import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, lastId, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireSuperAdmin, AuthError } from "@/lib/api-auth";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

export async function POST(req: NextRequest) {
  try {
    const user = requireSuperAdmin(req);
    const db = await getDb();

    const b = await body(req);
    const user_id = b.user_id;
    const prize_id = b.prize_id;
    const event_id = b.event_id || null;

    if (!user_id) return err("用户ID不能为空");
    if (!prize_id) return err("奖品ID不能为空");

    // 1. 检查奖品是否存在且有剩余
    const prize = queryOne(
      db,
      "SELECT * FROM prize_inventory WHERE id = ? AND deleted_at IS NULL",
      [prize_id]
    );
    if (!prize) return err("奖品不存在", 404);
    if (prize.remaining_quantity <= 0) return err("奖品库存不足");

    // 2. 如果是数字类型且有 cdk_codes，选取第一个未使用的兑换码
    let claimed_code = "";
    if (prize.type === "digital" && prize.cdk_codes) {
      let codes: string[];
      try {
        codes = JSON.parse(prize.cdk_codes as string);
      } catch {
        codes = [];
      }

      if (Array.isArray(codes) && codes.length > 0) {
        // 查找已被使用的兑换码
        const usedRows = queryAll(
          db,
          "SELECT claimed_code FROM prize_claims WHERE prize_id = ? AND claimed_code != '' AND deleted_at IS NULL",
          [prize_id]
        );
        const usedCodes = new Set(usedRows.map((r: any) => r.claimed_code));

        // 选取第一个未使用的
        const available = codes.find((c: string) => !usedCodes.has(c));
        if (available) {
          claimed_code = available;
        }
      }
    }

    // 3. 创建领取记录
    execute(db,
      `INSERT INTO prize_claims (user_id, event_id, prize_id, claimed_code) VALUES (?, ?, ?, ?)`,
      [user_id, event_id, prize_id, claimed_code]
    );
    const claimId = lastId(db);

    // 4. 减少库存
    execute(db,
      "UPDATE prize_inventory SET remaining_quantity = remaining_quantity - 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [prize_id]
    );

    saveDbSync();

    const claim = {
      id: claimId,
      user_id,
      event_id,
      prize_id,
      claimed_code,
      claimed_at: new Date().toISOString(),
    };

    return ok({ message: "发放成功", claim });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "发放奖品失败");
  }
}
