import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getAuthUser } from "@/lib/api-auth";
import { getOnboardingState } from "@/lib/onboarding";
import { err, ok } from "@/lib/response";

// GET /api/user/onboarding — 只读取当前用户引导进度，不强制触发任何操作。
export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  const db = await getDb();
  return ok(getOnboardingState(db, user.user_id), 200, {
    "Cache-Control": "private, no-store",
  });
}

