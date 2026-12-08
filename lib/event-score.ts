/**
 * 活动 AI 综合评分
 *
 * 思路：把活动的客观信息 + 玩家评论样本交给大模型，按四个维度打分并加权成总分。
 * 说明：评论量在几十条以内，直接全文投喂比"先 embedding 再聚类"更准更便宜，
 * 因此当前实现不使用向量检索；若将来评论上千条，可在此处先做聚类再分批评价。
 */

import { ChatOpenAI } from "@langchain/openai";
import { getDb, queryOne, queryAll, execute, lastId, saveDbSync } from "@/lib/db";

/** 四个评分维度（0-10 分），权重合计为 1 */
const WEIGHTS = {
  organization: 0.25, // 组织执行：流程、时间控制、规则说明、突发处理
  fun: 0.35, // 趣味性：玩法设计、节奏、重复游玩意愿
  participation: 0.2, // 参与度：上场率、互动、新人友好
  smoothness: 0.2, // 流畅度：服务器稳定性、掉线、等待时间
} as const;

type DimensionKey = keyof typeof WEIGHTS;

export const DIMENSION_LABEL: Record<DimensionKey, string> = {
  organization: "组织执行",
  fun: "趣味性",
  participation: "参与度",
  smoothness: "流畅度",
};

export interface AiScoreRecord {
  id: number;
  event_id: number;
  total_score: number;
  dimensions: Record<DimensionKey, number>;
  summary: string;
  evidence: string[];
  comment_count: number;
  rating_count: number;
  rating_avg: number;
  model: string;
  created_at: string;
}

interface RawScore {
  organization: number;
  fun: number;
  participation: number;
  smoothness: number;
  summary: string;
  evidence: string[];
}

/** 评论样本上限：控制 token 与延迟，超出时取点赞最高的若干条 + 最新若干条 */
const MAX_COMMENTS = 60;

/** 把模型返回的文本解析成结构化评分，非法输入直接抛错 */
function parseModelOutput(text: string): RawScore {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("模型未返回 JSON");

  const obj = JSON.parse(text.slice(start, end + 1));

  const num = (v: unknown, fallback = 0) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(10, Math.max(0, n));
  };

  return {
    organization: num(obj.organization),
    fun: num(obj.fun),
    participation: num(obj.participation),
    smoothness: num(obj.smoothness),
    summary: typeof obj.summary === "string" ? obj.summary.slice(0, 200) : "",
    evidence: Array.isArray(obj.evidence)
      ? obj.evidence.filter((e: unknown) => typeof e === "string").slice(0, 3).map((e: string) => e.slice(0, 120))
      : [],
  };
}

/** 按权重把四个维度折算成 0-100 总分 */
function calcTotal(d: Record<DimensionKey, number>): number {
  const raw =
    d.organization * WEIGHTS.organization +
    d.fun * WEIGHTS.fun +
    d.participation * WEIGHTS.participation +
    d.smoothness * WEIGHTS.smoothness;
  return Math.round(raw * 10);
}

function buildPrompt(input: {
  title: string;
  type: string;
  startTime: string;
  registrationCount: number;
  ratingAvg: number;
  ratingCount: number;
  likes: number;
  favorites: number;
  comments: Array<{ content: string; likes: number }>;
}): string {
  const commentsText = input.comments
    .map((c, i) => `${i + 1}. （${c.likes} 赞）${c.content}`)
    .join("\n");

  return `请为下面这场校园 Minecraft 社区活动打分。

【活动信息】
- 名称：${input.title}
- 类型：${input.type}
- 时间：${input.startTime || "未知"}
- 报名人数：${input.registrationCount}
- 玩家星级评分：平均 ${input.ratingAvg} 分（${input.ratingCount} 人）
- 点赞 / 收藏：${input.likes} / ${input.favorites}

【玩家评论（共 ${input.comments.length} 条）】
${commentsText}

【评分维度（每项 0-10 整数）】
- organization 组织执行：流程是否清晰、时间控制、规则说明、突发情况处理
- fun 趣味性：玩法设计、节奏、是否愿意再玩
- participation 参与度：上场人数、互动氛围、对新人是否友好
- smoothness 流畅度：服务器稳定、掉线、等待时间

【评分锚点（务必区分档位，不要都给 7-8 分）】
- 9-10：几乎无槽点，且有多条评论明确称赞
- 7-8：整体良好，存在少量吐槽但不影响体验
- 5-6：褒贬参半，或某个维度问题明显
- 3-4：多数评论在抱怨同一类问题
- 0-2：严重失败（大面积掉线、活动基本没进行）

【输出要求】
只输出一个 JSON 对象，不要 markdown 代码块、不要任何解释文字：
{"organization":8,"fun":9,"participation":7,"smoothness":8,"summary":"80 字以内的中文评价，先讲亮点再讲可改进点，客观不夸张","evidence":["从上面评论里原样摘抄的 2-3 句（不要改写，找不到合适句子就给空数组）"]}`;
}

/**
 * 为单个活动生成 AI 评分并落库
 * @throws 活动不存在 / 非已结束 / 评论样本不足 / 模型不可用
 */
export async function generateEventAiScore(eventId: number): Promise<AiScoreRecord> {
  const db = await getDb();

  const event = queryOne(db, "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL", [eventId]);
  if (!event) throw new Error("活动不存在");
  if (event.status !== "ended") throw new Error("只有已结束的活动才能生成 AI 评分");

  const registrationCount =
    (queryOne(db, "SELECT COUNT(*) AS cnt FROM registrations WHERE event_id = ?", [eventId])
      ?.cnt as number) || 0;

  const ratingStat = queryOne(
    db,
    "SELECT COUNT(*) AS cnt, COALESCE(AVG(rating), 0) AS avg FROM event_ratings WHERE event_id = ?",
    [eventId],
  ) as { cnt: number; avg: number } | null;

  // 只取已审核通过的评论，按点赞优先 + 时间新
  const comments = queryAll(
    db,
    `SELECT content, likes FROM event_comments
     WHERE event_id = ? AND deleted_at IS NULL AND status = 'approved'
     ORDER BY likes DESC, id DESC
     LIMIT ?`,
    [eventId, MAX_COMMENTS],
  ) as Array<{ content: string; likes: number }>;

  if (comments.length < 3) {
    throw new Error(`评论样本不足（当前 ${comments.length} 条，至少需要 3 条）`);
  }

  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) throw new Error("AI_API_KEY 未配置");

  const modelName = process.env.AI_MODEL || "deepseek-chat";
  const model = new ChatOpenAI({
    apiKey,
    model: modelName,
    configuration: { baseURL: process.env.AI_BASE_URL || "https://api.deepseek.com/v1" },
    temperature: 0,
    maxTokens: 800,
  });

  const prompt = buildPrompt({
    title: event.title,
    type: event.type,
    startTime: event.start_time || "",
    registrationCount,
    ratingAvg: Number((ratingStat?.avg || 0).toFixed(2)),
    ratingCount: ratingStat?.cnt || 0,
    likes: Number(event.likes) || 0,
    favorites: Number(event.favorites) || 0,
    comments,
  });

  const res = await model.invoke([
    {
      role: "system",
      content:
        "你是校园 Minecraft 社区的活动评审助手。评分必须基于提供的评论证据，保持跨活动一致的标准，不因个别情绪化评论大幅波动。",
    },
    { role: "user", content: prompt },
  ]);

  const text = typeof res.content === "string" ? res.content : JSON.stringify(res.content);
  const raw = parseModelOutput(text);

  const dimensions = {
    organization: raw.organization,
    fun: raw.fun,
    participation: raw.participation,
    smoothness: raw.smoothness,
  } as Record<DimensionKey, number>;
  const total = calcTotal(dimensions);

  execute(
    db,
    `INSERT INTO event_ai_scores
       (event_id, total_score, dimensions, summary, evidence, comment_count, rating_count, rating_avg, model)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      eventId,
      total,
      JSON.stringify(dimensions),
      raw.summary,
      JSON.stringify(raw.evidence),
      comments.length,
      ratingStat?.cnt || 0,
      Number((ratingStat?.avg || 0).toFixed(2)),
      modelName,
    ],
  );
  const id = lastId(db);
  saveDbSync();

  return {
    id,
    event_id: eventId,
    total_score: total,
    dimensions,
    summary: raw.summary,
    evidence: raw.evidence,
    comment_count: comments.length,
    rating_count: ratingStat?.cnt || 0,
    rating_avg: Number((ratingStat?.avg || 0).toFixed(2)),
    model: modelName,
    created_at: new Date().toISOString(),
  };
}

/** 读取活动最新一次 AI 评分（不存在的返回 null） */
export async function fetchLatestAiScore(eventId: number): Promise<AiScoreRecord | null> {
  const db = await getDb();
  const row = queryOne(
    db,
    "SELECT * FROM event_ai_scores WHERE event_id = ? ORDER BY id DESC LIMIT 1",
    [eventId],
  );
  if (!row) return null;

  let dimensions: Record<DimensionKey, number> = {
    organization: 0,
    fun: 0,
    participation: 0,
    smoothness: 0,
  };
  let evidence: string[] = [];
  try {
    dimensions = { ...dimensions, ...JSON.parse(row.dimensions || "{}") };
  } catch {}
  try {
    const parsed = JSON.parse(row.evidence || "[]");
    if (Array.isArray(parsed)) evidence = parsed;
  } catch {}

  return {
    id: row.id,
    event_id: row.event_id,
    total_score: row.total_score,
    dimensions,
    summary: row.summary || "",
    evidence,
    comment_count: row.comment_count,
    rating_count: row.rating_count,
    rating_avg: row.rating_avg,
    model: row.model || "",
    created_at: row.created_at,
  };
}
