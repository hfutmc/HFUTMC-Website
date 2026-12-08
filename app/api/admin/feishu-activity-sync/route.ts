import type { NextRequest } from "next/server";
import { AuthError, requireSuperAdmin } from "@/lib/api-auth";
import { err, ok } from "@/lib/response";
import { sheetHeaders, syncConfigured, syncEvents } from "@/lib/feishu-event-sync";

let syncing = false;
const headers = {"Cache-Control":"private, no-store"};

export async function GET(req: NextRequest) {
  try {
    requireSuperAdmin(req);
    return ok({configured:syncConfigured(),headers:sheetHeaders},200,headers);
  } catch (error) {
    return error instanceof AuthError ? err(error.message,error.status) : err("读取同步配置失败",500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = requireSuperAdmin(req);
    const body = await req.json().catch(() => null);
    if (body?.dryRun !== true && body?.dryRun !== false) return err("请选择预览或同步");
    if (syncing) return err("已有同步任务运行中，请稍后重试",409);
    syncing = true;
    try { return ok(await syncEvents(actor.user_id,body.dryRun,body.previewToken),200,headers); }
    finally { syncing = false; }
  } catch (error) {
    return error instanceof AuthError ? err(error.message,error.status) :
      err(error instanceof Error ? error.message : "活动同步失败",502);
  }
}
