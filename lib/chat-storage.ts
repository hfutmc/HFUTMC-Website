/**
 * 游客对话本地存储
 *
 * 登录用户的会话存在数据库（chat_conversations / chat_messages），
 * 未登录游客的对话记录存在 localStorage，刷新/重开窗口后仍可找回。
 */

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface GuestConversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

const STORAGE_KEY = "hfut_mc_chat_guest_convs";
const MAX_CONVERSATIONS = 30;

function readAll(): GuestConversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is GuestConversation =>
        !!c && typeof c.id === "string" && Array.isArray(c.messages),
    );
  } catch {
    return [];
  }
}

function writeAll(list: GuestConversation[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_CONVERSATIONS)));
  } catch {
    // 存储已满时忽略，不阻塞对话
  }
}

/** 按更新时间倒序列出游客会话 */
export function listGuestConversations(): GuestConversation[] {
  return readAll().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getGuestConversation(id: string): GuestConversation | null {
  return readAll().find((c) => c.id === id) || null;
}

/** 新建一个空会话并持久化 */
export function createGuestConversation(): GuestConversation {
  const conv: GuestConversation = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: "新对话",
    updatedAt: Date.now(),
    messages: [],
  };
  writeAll([conv, ...readAll()]);
  return conv;
}

/** 覆盖保存会话（标题/消息/更新时间） */
export function saveGuestConversation(conv: GuestConversation): void {
  const rest = readAll().filter((c) => c.id !== conv.id);
  writeAll([{ ...conv, updatedAt: Date.now() }, ...rest]);
}

export function deleteGuestConversation(id: string): void {
  writeAll(readAll().filter((c) => c.id !== id));
}
