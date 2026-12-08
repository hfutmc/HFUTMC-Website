import type { NextRequest } from "next/server";
import { AuthError, requireAdmin } from "@/lib/api-auth";
import { getDb, queryOne } from "@/lib/db";
import { checkManagedServer } from "@/lib/managed-server-status";
import { err, ok } from "@/lib/response";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireAdmin(req);
    const { id } = await params;
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) < 1) return err("无效的服务器编号");
    const server = queryOne(await getDb(), "SELECT address FROM servers WHERE id = ? AND deleted_at IS NULL", [Number(id)]);
    if (!server) return err("服务器不存在", 404);
    const check = checkManagedServer(Number(id), server.address ?? "");
    if (!check) return err("检测任务较多，请稍后重试", 429);
    return ok(await check, 200, { "Cache-Control": "private, no-store" });
  } catch (error) {
    if (error instanceof AuthError) return err(error.message, error.status);
    return err("暂时无法检测服务器", 500);
  }
}
