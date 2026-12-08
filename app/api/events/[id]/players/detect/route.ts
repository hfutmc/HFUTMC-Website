import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";

/**
 * 从服务器日志文本中识别玩家 ID 并统计出现次数。
 * 支持常见格式：
 * - 英文原版/Paper：`PlayerName joined the game` / `PlayerName left the game`
 * - 中文插件：`玩家 PlayerName 加入了游戏` / `玩家 PlayerName 离开了游戏`
 * Minecraft ID 规范：[A-Za-z0-9_]，3~16 位。
 */
function detectPlayers(log: string): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  const lines = String(log || "").split(/\r?\n/);
  const NAME = "[A-Za-z0-9_]{3,16}";
  const reEn = new RegExp(`\\b(${NAME})\\s+(?:joined|left) the game`, "gi");
  const reZh = new RegExp(`玩家\\s*(${NAME})\\s*(?:加入|离开)(?:了)?\\s*游戏`, "g");

  for (const line of lines) {
    let m: RegExpExecArray | null;
    reEn.lastIndex = 0;
    while ((m = reEn.exec(line)) !== null) {
      const name = m[1];
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    reZh.lastIndex = 0;
    while ((m = reZh.exec(line)) !== null) {
      const name = m[1];
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

// POST /api/events/[id]/players/detect — 粘贴服务器日志，识别玩家 ID 并统计（仅管理员，不落库）
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireAdmin(req);
    const { id } = await params;
    let body: { log?: string } = {};
    try { body = await req.json(); } catch { /* 忽略 */ }

    if (!body.log || !body.log.trim()) return err("请粘贴服务器日志内容", 400);

    const players = detectPlayers(body.log);

    if (players.length === 0) {
      return ok({ players: [], message: "未识别到玩家 ID，请检查日志格式" });
    }
    return ok({ event_id: Number(id), players, total: players.reduce((s, p) => s + p.count, 0) });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "日志解析失败", 500);
  }
}
