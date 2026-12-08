import { getCachedMcStatus, queryMcStatus } from "@/lib/mc-status";

// GET /api/server/status — 活动服务器实时在线人数（Minecraft SLP 协议）
// 30 秒内存缓存（见 lib/mc-status.ts），同一窗口内的所有请求共用一次真实握手
export async function GET() {
  const data = process.env.HFUTMC_UI_DEMO === "1"
    ? { online: true, players: 12, max: 60, version: "1.21.x" }
    : getCachedMcStatus() ?? (await queryMcStatus());
  return new Response(JSON.stringify({ code: 0, message: "ok", data }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=30" },
  });
}
