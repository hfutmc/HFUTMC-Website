/**
 * 冰糖助手 AI 问答接口
 *
 * POST /api/ai/chat
 * Body: { messages: [{ role: "user" | "assistant", content: string }] }
 *
 * 工作流：
 *   1. 从用户问题中提取关键词
 *   2. 在飞书知识库中检索相关文档段落
 *   3. 将检索结果作为上下文注入 system prompt
 *   4. 调用免费大模型生成回答
 *
 * 环境变量 (.env.local)：
 *   FEISHU_APP_ID      飞书应用 ID（必填，否则无法检索知识库）
 *   FEISHU_APP_SECRET  飞书应用密钥
 *   AI_API_KEY         AI 模型 API Key（选填，不填则使用离线兜底回复）
 *   AI_MODEL           模型名称（默认 deepseek-chat）
 *   AI_BASE_URL        模型 API 地址（默认 https://api.deepseek.com/v1）
 */

import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, queryValue, execute, saveDbSync } from "@/lib/db";
import { searchFeishuDocs, isFeishuConfigured } from "@/lib/feishu";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";
import { sanitizeText } from "@/lib/sanitize";
import type { FeishuSearchItem } from "@/lib/feishu";
// LangChain 工具调用：让模型自主决定是否查询实时数据（活动/服务器）
import { ChatOpenAI } from "@langchain/openai";
import { queryMcStatus } from "@/lib/mc-status";
import { EVENT_TYPE_LABEL, EVENT_STATUS_LABEL } from "@/types";

/** 构建注入飞书文档上下文的 system prompt */
async function buildSystemPrompt(docs: FeishuSearchItem[]): Promise<string> {
  const basePrompt = `你是"冰糖"，合工大 Minecraft 社区的 AI 看板娘助手。你的职责是用友好、活泼的语气回答关于社区、活动、服务器、Minecraft 玩法等问题。

回答规则：
- 优先使用下方【知识库参考】中的信息回答，引用时注明出处
- 如果知识库中没有相关信息，基于你对 Minecraft 的了解诚实回答
- 回答用中文，保持简短清晰，适合 Minecraft 玩家阅读
- 涉及实时信息（活动时间、服务器状态等）时，提醒用户以官网为准`;

  // 读取管理员自定义上下文
  let customContext = "";
  // 读取已吸收的网站内容
  let siteContent = "";
  try {
    const db = await getDb();
    const row = queryOne(
      db,
      "SELECT context_text FROM ai_context WHERE id = 1",
    );
    if (row?.context_text) {
      customContext = row.context_text;
    }

    // 读取网站吸收内容（最多 15000 字符）
    const pages = queryAll(
      db,
      "SELECT title, content FROM site_content ORDER BY id",
    );
    if (pages.length > 0) {
      siteContent = pages
        .map((p: any) => `[${p.title}]\n${p.content}`)
        .join("\n\n---\n\n")
        .substring(0, 15000);
    }
  } catch {
    // DB 不可用时静默跳过
  }

  const parts = [basePrompt];

  if (customContext) {
    parts.push(`【管理员自定义上下文】
以下内容由社区管理员手动提供，请优先参考：

${customContext}`);
  }

  if (siteContent) {
    parts.push(`【网站内容】
以下是从社区网站自动吸收的页面内容，可作为回答参考：

${siteContent}`);
  }

  if (docs.length > 0) {
    const context = docs
      .map((d, i) => `[文档${i + 1}] ${d.title}\n${d.content}`)
      .join("\n\n---\n\n");
    parts.push(`【知识库参考】
以下是从社区飞书知识库中检索到的相关文档：

${context}

请基于以上文档内容回答用户问题。若文档内容不足以回答，可以结合常识补充，但需明确区分。`);
  }

  return parts.join("\n\n");
}

// ===== LangChain 工具调用 =====
// 定义可被模型自主调用的工具（OpenAI 兼容 function calling，DeepSeek 同样支持）：
//   1. get_activities    查社区活动列表
//   2. get_server_status 查活动服务器在线人数
// 模型觉得需要实时数据时会在回复前先调用工具，我们执行后把结果回传，模型再组织回答。

const TOOLS = [
  {
    type: "function",
    function: {
      name: "get_activities",
      description: "查询社区活动列表，可按状态和数量过滤。状态可选：planning(筹划中)、ongoing(进行中)、ended(已结束)、interrupted(已中断)。",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["planning", "ongoing", "ended", "interrupted"], description: "按状态过滤（可选）" },
          limit: { type: "number", description: "返回条数，默认 5，最多 10" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_server_status",
      description: "查询活动 Minecraft 服务器当前的在线人数与最大人数。",
      parameters: { type: "object", properties: {} },
    },
  },
];

/** 工具：查询活动列表（返回给模型的文本） */
async function toolGetActivities(args: { status?: string; limit?: number }): Promise<string> {
  try {
    const db = await getDb();
    const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);
    const params: any[] = [];
    let where = "deleted_at IS NULL";
    if (args.status) {
      where += " AND status = ?";
      params.push(args.status);
    }
    const rows = queryAll(
      db,
      // events 表没有 registration_count 列，需用子查询现算（真实报名 + 手动覆盖），否则整条 SQL 报错
      `SELECT title, type, status, start_time,
         (SELECT COUNT(*) FROM registrations r WHERE r.event_id = events.id) + COALESCE(registration_override, 0) AS registration_count
       FROM events WHERE ${where} ORDER BY id DESC LIMIT ?`,
      [...params, limit],
    );
    if (!rows.length) return "暂无符合条件的活动。";
    return rows
      .map((r: any) => {
        const typeLabel = (EVENT_TYPE_LABEL as Record<string, string>)[String(r.type)] ?? String(r.type);
        const statusLabel = (EVENT_STATUS_LABEL as Record<string, string>)[String(r.status)] ?? String(r.status);
        return `- ${r.title}（${typeLabel}，${statusLabel}${r.start_time ? `，开始时间 ${r.start_time}` : ""}，报名 ${r.registration_count} 人）`;
      })
      .join("\n");
  } catch (e: any) {
    return "查询活动失败：" + (e?.message || "未知错误");
  }
}

/** 工具：查询服务器在线人数（返回给模型的文本） */
async function toolGetServerStatus(): Promise<string> {
  const s = await queryMcStatus();
  if (!s.online) return "活动服务器当前离线或未响应。";
  return `活动服务器在线 ${s.players} / ${s.max} 人${s.version ? `，版本 ${s.version}` : ""}${s.motd ? `，服务器描述：${s.motd}` : ""}`;
}

async function executeTool(name: string, args: any): Promise<string> {
  switch (name) {
    case "get_activities":
      return toolGetActivities(args || {});
    case "get_server_status":
      return toolGetServerStatus();
    default:
      return `未知工具：${name}`;
  }
}

/**
 * 带工具调用的 AI 回答：
 * 1. 绑定工具后第一轮 invoke，若模型返回 tool_calls 则逐个执行；
 * 2. 把工具结果以 tool 消息回传，再 invoke 让模型基于结果组织最终回答；
 * 3. 最多 3 轮工具循环，防止模型陷入死循环。
 */
async function callAIWithTools(systemPrompt: string, messages: Array<{ role: string; content: string }>): Promise<string> {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    throw new Error("AI_API_KEY 未配置");
  }

  const model = new ChatOpenAI({
    apiKey,
    model: process.env.AI_MODEL || "deepseek-chat",
    configuration: { baseURL: process.env.AI_BASE_URL || "https://api.deepseek.com/v1" },
    temperature: 0.7,
    maxTokens: 1000,
  });
  const modelWithTools = model.bindTools(TOOLS);

  const msgs: any[] = [{ role: "system", content: systemPrompt }, ...messages];

  let res = await modelWithTools.invoke(msgs);
  let guard = 0;
  while (res.tool_calls?.length && guard < 3) {
    guard += 1;
    const next: any[] = [...msgs, res];
    for (const tc of res.tool_calls) {
      let result: string;
      try {
        result = await executeTool(tc.name!, JSON.parse(typeof tc.args === "string" ? tc.args : "{}"));
      } catch (e: any) {
        result = "工具执行失败：" + (e?.message || "未知错误");
      }
      next.push({ role: "tool", content: result, tool_call_id: tc.id });
    }
    msgs.splice(0, msgs.length, ...next);
    res = await modelWithTools.invoke(msgs);
  }

  const content = res.content;
  return typeof content === "string" ? content : "";
}

/** 离线兜底回复 */
function fallbackReply(): string {
  const replies = [
    "冰糖暂时休息中~ 管理员正在配置 AI 能力，稍后我就回来！（提示：在 .env.local 中设置 AI_API_KEY 即可启用）",
    "呜哇，冰糖的 AI 大脑还没接上呢！请联系管理员配置 API Key~",
  ];
  return replies[Math.floor(Math.random() * replies.length)];
}

/**
 * 登录用户的对话落库：写入本轮 user 消息与助手回复，并维护标题/更新时间。
 * 会话必须属于该用户，否则静默跳过（不影响正常问答）。游客记录由前端存 localStorage。
 */
async function persistConversation(
  userId: number,
  conversationId: number,
  userText: string,
  reply: string,
): Promise<void> {
  try {
    const db = await getDb();
    const conv = queryOne(
      db,
      "SELECT id, title FROM chat_conversations WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
      [conversationId, userId],
    );
    if (!conv) return;

    execute(
      db,
      "INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'user', ?)",
      [conversationId, userText],
    );
    execute(
      db,
      "INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'assistant', ?)",
      [conversationId, reply],
    );

    // 首轮对话自动把问题作为会话标题
    const count = queryValue<number>(
      db,
      "SELECT COUNT(*) FROM chat_messages WHERE conversation_id = ?",
      [conversationId],
    ) || 0;
    if (count <= 2 && (!conv.title || conv.title === "新对话")) {
      execute(db, "UPDATE chat_conversations SET title = ? WHERE id = ?", [
        userText.slice(0, 20),
        conversationId,
      ]);
    }

    execute(db, "UPDATE chat_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [
      conversationId,
    ]);
    saveDbSync();
  } catch (e) {
    console.warn("[冰糖] 对话落库失败:", e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const messages: Array<{ role: string; content: string }> = body.messages || [];
    // 登录用户可指定会话 id，服务端把本轮问答写入该会话
    const conversationId = Number(body.conversation_id) || 0;

    if (!messages.length) return err("请提供对话内容", 400);

    // 净化所有消息内容
    const cleaned = messages.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: sanitizeText(m.content, 2000),
    }));

    const userQuery = cleaned.filter((m) => m.role === "user").pop()?.content || "";

    // 1. 检索飞书知识库（限时 6 秒，超时则跳过检索继续回答，避免整轮对话被上游拖死）
    let docs: FeishuSearchItem[] = [];
    if (isFeishuConfigured() && userQuery) {
      docs = await Promise.race([
        searchFeishuDocs(userQuery, 3),
        new Promise<FeishuSearchItem[]>((resolve) =>
          setTimeout(() => resolve([]), 6000),
        ),
      ]);
    }

    // 2. 构建 system prompt
    const systemPrompt = await buildSystemPrompt(docs);

    // 3. 调用 AI 模型（带工具调用，离线兜底）
    let reply: string;
    try {
      reply = await callAIWithTools(systemPrompt, cleaned);
    } catch (aiErr: any) {
      // 模型不可用的离线兜底（LangChain 抛错消息不固定，按特征匹配）
      const msg = String(aiErr?.message || "");
      if (msg.includes("AI_API_KEY 未配置") || /key|401|authentication|network|connection|timeout/i.test(msg)) {
        console.warn("[冰糖] AI 模型不可用，使用离线回复:", msg);
        reply = fallbackReply();
      } else {
        throw aiErr;
      }
    }

    const safeReply = sanitizeText(reply, 5000);

    // 4. 登录用户落库（游客记录由前端 localStorage 保存）
    const authUser = getAuthUser(req);
    if (authUser && conversationId && userQuery) {
      await persistConversation(authUser.user_id, conversationId, userQuery, safeReply);
    }

    return ok({
      reply: safeReply,
      docs_used: docs.length,
      conversation_id: conversationId || undefined,
    });
  } catch (e: any) {
    console.error("[冰糖] 问答异常:", e);
    return err(e.message || "问答服务异常", 500);
  }
}
