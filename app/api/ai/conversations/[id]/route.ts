/**
 * 单个会话
 *
 * GET    /api/ai/conversations/[id]  读取会话详情 + 全部消息（仅限本人）
 * DELETE /api/ai/conversations/[id]  软删除会话（仅限本人）
 */

import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, execute, saveDbSync } from "@/lib/db";
import { getAuthUser } from "@/lib/api-auth";
import { ok, err } from "@/lib/response";

async function loadOwnedConversation(userId: number, id: string) {
  const db = await getDb();
  const conv = queryOne(
    db,
    "SELECT id, title, created_at, updated_at FROM chat_conversations WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
    [id, userId],
  );
  return { db, conv };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  try {
    const { id } = await params;
    const { db, conv } = await loadOwnedConversation(user.user_id, id);
    if (!conv) return err("会话不存在", 404);

    const messages = queryAll(
      db,
      "SELECT id, role, content, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC",
      [id],
    );

    return ok({ conversation: conv, messages });
  } catch (e: any) {
    return err(e?.message || "读取会话失败", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = getAuthUser(req);
  if (!user) return err("请先登录", 401);

  try {
    const { id } = await params;
    const { db, conv } = await loadOwnedConversation(user.user_id, id);
    if (!conv) return err("会话不存在", 404);

    execute(db, "UPDATE chat_conversations SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    saveDbSync();

    return ok({ id: Number(id) });
  } catch (e: any) {
    return err(e?.message || "删除会话失败", 500);
  }
}
