import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { AuthError, requireSuperAdmin } from "@/lib/api-auth";
import { getDb } from "@/lib/db";
import { err, ok } from "@/lib/response";
import { addEdgeRule, edgeConfigured, readEdgeEvents, readEdgeRules, removeEdgeRule } from "@/lib/cloudflare-security";
import { getR2Usage } from "@/lib/r2";
import { getVisitorIp, normalizeIp, readSiteAccess, removeSiteRule, saveSiteRule, trustsCloudflare } from "@/lib/site-access";

const noStore = { "Cache-Control": "private, no-store" };

async function report<T>(load: () => Promise<T>) {
  try { return { data: await load() }; }
  catch (error) { return { error: error instanceof Error ? error.message : "查询失败" }; }
}

export async function GET(req: NextRequest) {
  try {
    requireSuperAdmin(req);
    const [database, storage, rules, events, access] = await Promise.all([
      report(async () => { (await getDb()).prepare("SELECT 1").get(); return true; }),
      report(getR2Usage),
      edgeConfigured ? report(readEdgeRules) : { error: "未配置 CF_ZONE_ID / CF_API_TOKEN" },
      edgeConfigured ? report(readEdgeEvents) : { error: "未配置 CF_ZONE_ID / CF_API_TOKEN" },
      report(async () => readSiteAccess()),
    ]);
    return ok({ database, storage, rules, events, access, uptime: Math.round(process.uptime()) }, 200, noStore);
  } catch (error) {
    return error instanceof AuthError ? err(error.message, error.status) : err("读取健康状态失败", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    requireSuperAdmin(req);
    const body = await req.json().catch(() => null);
    if (body?.scope === "site") {
      const ip = typeof body.ip === "string" ? normalizeIp(body.ip) : null;
      if (!ip) return err("请输入有效的 IPv4 或 IPv6 地址");
      if (body.operation === "delete") removeSiteRule(ip);
      else if (body.operation === "add" && (body.mode === "block" || body.mode === "whitelist")) {
        if (!trustsCloudflare()) return err("请先启用可信访客 IP 来源");
        if (body.mode === "block") {
          const currentIp = getVisitorIp(req.headers);
          if (!currentIp) return err("无法识别当前管理连接的 IP，请通过本站公开域名进入后台后重试");
          if (currentIp === ip) return err("不能封禁当前管理连接的 IP");
        }
        saveSiteRule(ip, body.mode);
      } else return err("未知操作");
    } else if (body?.operation === "delete") {
      if (typeof body.id !== "string" || !/^[a-f0-9]{32}$/i.test(body.id)) return err("无效的规则 ID");
      await removeEdgeRule(body.id);
    } else if (body?.operation === "add") {
      const ip = typeof body.ip === "string" ? body.ip.trim() : "";
      const version = isIP(ip);
      if (!version || (body.mode !== "block" && body.mode !== "whitelist")) return err("请输入有效的 IPv4 或 IPv6 地址和规则类型");
      await addEdgeRule(ip, version, body.mode);
    } else return err("未知操作");
    return ok({ saved:true }, 200, noStore);
  } catch (error) {
    return error instanceof AuthError ? err(error.message, error.status) :
      err(error instanceof Error ? error.message : "保存规则失败", 502);
  }
}
