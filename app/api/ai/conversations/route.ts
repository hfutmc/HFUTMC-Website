/**
 * 冰糖对话会话
 *
 * GET  /api/ai/conversations  当前登录用户的会话列表（按更新时间倒序）
 * POST /api/ai/conversations  新建一个空会话，返回会话 id
 *
 * 游客不走这里，对话记录存在浏览器 localStorage。
 */

import { NextRequest } from "next/server";
import { getDb, queryAll, execute, lastId, saveDbSync } from "@/lib/db";
import { getAuthUser } from "@/lib/api-auth";
import { ok, err } from "@/lib/response";
import { sanitizeText } from "@/lib/sanitize";

export async function GET(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  try {
    const db = await getDb();
    const rows = queryAll(
      db,
      `SELECT c.id, c.title, c.created_at, c.updated_at,
              (SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id) AS message_count
       FROM chat_conversations c
       WHERE c.user_id = ? AND c.deleted_at IS NULL
       ORDER BY c.updated_at DESC, c.id DESC
       LIMIT 50`,
      [user.user_id],
    );
    return ok(rows);
  } catch (e: any) {
    return err(e?.message || "获取会话列表失败", 500);
  }
}

export async function POST(req: NextRequest) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  try {
    const body = await req.json().catch(() => ({}));
    const rawTitle = typeof body?.title === "string" ? body.title : "";
    const title = rawTitle ? sanitizeText(rawTitle, 60) || "新对话" : "新对话";

    const db = await getDb();
    execute(
      db,
      "INSERT INTO chat_conversations (user_id, title) VALUES (?, ?)",
      [user.user_id, title],
    );
    const id = lastId(db);
    saveDbSync();

    return ok({ id, title });
  } catch (e: any) {
    return err(e?.message || "新建会话失败", 500);
  }
}
