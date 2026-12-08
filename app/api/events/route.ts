import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, execute, lastId, saveDbSync } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { requireAdmin } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";

async function body(req: NextRequest) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/** 解析勋章分槽位设置（{participation|gold|silver|bronze: slug}），非法 JSON 时返回空对象 */
function parseMedalSlugs(raw: unknown): Record<string, string> {
  try {
    const obj = JSON.parse(String(raw || "{}"));
    if (obj && typeof obj === "object") return obj as Record<string, string>;
  } catch {}
  return {};
}

function toEventItem(e: any, hostName: string, regCount: number, aiScore?: number | null) {
  return {
    id: e.id,
    title: e.title,
    type: e.type,
    status: e.status,
    host_id: e.host_id,
    host_name: e.host_name || hostName, // 后台可自定义的主持者文本，优先于 host_id 关联
    reward_description: e.reward_description,
    submitter: e.submitter || "",
    file_url: e.file_url || "",
    start_time: e.start_time,
    end_time: e.end_time,
    content: e.content || "",
    image_urls: e.image_urls || "[]",
    likes: e.likes,
    favorites: e.favorites,
    medal_slug: e.medal_slug || "",
    medal_slugs: parseMedalSlugs(e.medal_slugs),
    fun_facts: e.fun_facts || "[]",
    featured: Number(e.featured) || 0, // 头条标记：列表页置顶 + 卡片头部金色标签
    // 报名数 = 真实报名 + 后台手动覆盖值
    registration_count: regCount + (Number(e.registration_override) || 0),
    real_registration_count: regCount,
    // AI 综合评分（最新一次），未生成的为 null
    ai_score: aiScore ?? null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const db = await getDb();
    const url = new URL(req.url);
    // 非数字参数会让 parseInt 得到 NaN，直接进 LIMIT/OFFSET 会整条 SQL 报错（500），这里回落到默认值
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1") || 1);
    const pageSize = Math.max(1, parseInt(url.searchParams.get("page_size") || "20") || 20);
    const type = url.searchParams.get("type");
    const status = url.searchParams.get("status");
    const sort = url.searchParams.get("sort") || "latest";
    // 列表页筛选：活动名 / 主持人 / 时间范围
    const keyword = url.searchParams.get("keyword")?.trim();
    const host = url.searchParams.get("host")?.trim();
    const timeFrom = url.searchParams.get("time_from")?.trim(); // YYYY-MM-DD，活动与该范围有重叠即命中
    const timeTo = url.searchParams.get("time_to")?.trim();

    const conditions: string[] = ["e.deleted_at IS NULL"];
    const params: any[] = [];

    if (type) {
      conditions.push("e.type = ?");
      params.push(type);
    }
    if (status) {
      conditions.push("e.status = ?");
      params.push(status);
    }
    if (keyword) {
      conditions.push("e.title LIKE ?");
      params.push(`%${keyword}%`);
    }
    if (host) {
      // 支持按后台自定义的主持者文本 或 host_id 关联的用户名 匹配
      conditions.push("(e.host_name LIKE ? OR u.littleskin_id LIKE ?)");
      params.push(`%${host}%`, `%${host}%`);
    }
    if (timeFrom) {
      // 单日活动 end_time 多为 NULL，用 COALESCE 回退到 start_time；
      // date() 归一化混存的日期格式（"2026-08-02" / "2026-08-09T20:00" / ISO 带 Z）
      conditions.push("date(COALESCE(e.end_time, e.start_time)) >= ?");
      params.push(timeFrom);
    }
    if (timeTo) {
      conditions.push("date(e.start_time) <= ?");
      params.push(timeTo);
    }
    if (sort === "upcoming") {
      conditions.push("e.status IN ('planning', 'ongoing')");
      conditions.push("date(COALESCE(e.end_time, e.start_time)) >= date('now', '+8 hours')");
    }

    const whereClause = conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

    // 默认排序：头条活动始终置顶（featured=1），其余按最新创建排
    let orderClause = "ORDER BY e.featured DESC, e.created_at DESC";
    if (sort === "likes") {
      orderClause = "ORDER BY e.featured DESC, e.likes DESC, e.created_at DESC";
    } else if (sort === "registrations") {
      // events 表没有 registration_count 列，报名数 = 真实报名 + 手动覆盖，需用子查询计算
      orderClause =
        "ORDER BY e.featured DESC, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) + COALESCE(e.registration_override, 0) DESC, e.created_at DESC";
    } else if (sort === "favorites") {
      orderClause = "ORDER BY e.featured DESC, e.favorites DESC, e.created_at DESC";
    } else if (sort === "upcoming") {
      orderClause = "ORDER BY date(e.start_time) IS NULL, datetime(e.start_time) ASC, e.id ASC";
    }

    // 关联 users 用于主持人筛选；LEFT JOIN 不影响无筛选时的行数
    const fromClause = "FROM events e LEFT JOIN users u ON e.host_id = u.id";

    // Count total
    const countRow = queryOne(db, `SELECT COUNT(*) as cnt ${fromClause} ${whereClause}`, params);
    const total = (countRow?.cnt as number) || 0;

    const offset = (page - 1) * pageSize;

    const events = queryAll(
      db,
      `SELECT e.* ${fromClause} ${whereClause} ${orderClause} LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    // Batch query registration counts
    const regCountsMap: Record<number, number> = {};
    if (events.length > 0) {
      const eventIds = events.map((e: any) => e.id);
      const placeholders = eventIds.map(() => "?").join(",");
      const regRows = queryAll(
        db,
        `SELECT event_id, COUNT(*) as cnt FROM registrations WHERE event_id IN (${placeholders}) GROUP BY event_id`,
        eventIds
      );
      for (const row of regRows) {
        regCountsMap[row.event_id as number] = row.cnt as number;
      }
    }

    // 批量查询主持人用户名（避免 N+1：50 条事件不再循环 50 次单查）
    const items = [];
    if (events.length > 0) {
      const hostIds = [...new Set(events.map((e: any) => e.host_id).filter((id: any) => id != null))];
      const hostMap: Record<number, string> = {};
      if (hostIds.length > 0) {
        const hostPlaceholders = hostIds.map(() => "?").join(",");
        const hostRows = queryAll(
          db,
          `SELECT id, littleskin_id FROM users WHERE id IN (${hostPlaceholders})`,
          hostIds,
        );
        for (const r of hostRows) hostMap[r.id as number] = r.littleskin_id as string;
      }

      // 批量取每个活动最新一次 AI 评分（列表角标用）
      const scoreMap: Record<number, number> = {};
      const aiPlaceholders = events.map(() => "?").join(",");
      const aiRows = queryAll(
        db,
        `SELECT s.event_id, s.total_score
         FROM event_ai_scores s
         JOIN (
           SELECT event_id, MAX(id) AS max_id
           FROM event_ai_scores
           WHERE event_id IN (${aiPlaceholders})
           GROUP BY event_id
         ) t ON t.max_id = s.id`,
        events.map((e: any) => e.id),
      );
      for (const r of aiRows) scoreMap[r.event_id as number] = r.total_score as number;

      for (const e of events) {
        const hostName = hostMap[e.host_id as number] || "未知";
        const regCount = regCountsMap[e.id as number] || 0;
        items.push(toEventItem(e, hostName, regCount, scoreMap[e.id as number] ?? null));
      }
    }

    return ok({ items, total, page, page_size: pageSize }, 200, {
      "Cache-Control": PUBLIC_CACHE,
    });
  } catch (e: any) {
    return err(e.message || "获取活动列表失败", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = requireAdmin(req);
    const db = await getDb();
    const raw = await body(req);
    const data = sanitizeStrings(raw, [
      "title", "reward_description", "content", "submitter", "host_name", "medal_slug", "fun_facts",
    ], 20000);

    // 兼容旧库：featured 列可能尚未添加（dev server 未重启），先幂等补列再插入
    try { execute(db, "ALTER TABLE events ADD COLUMN featured INTEGER NOT NULL DEFAULT 0"); } catch {}
    // 头条最多 3 个：新建头条活动时校验
    if (raw.featured) {
      const cnt = queryAll(db, "SELECT id FROM events WHERE deleted_at IS NULL AND featured = 1").length;
      if (cnt >= 3) return err("头条活动最多设置 3 个，请先取消其他活动的头条", 400);
    }

    const hostId = user.user_id;

    // 勋章分槽位设置（对象 → JSON 字符串存储），校验只保留 4 个档位键
    let medalSlugs = "{}";
    if (raw.medal_slugs && typeof raw.medal_slugs === "object") {
      const clean: Record<string, string> = {};
      for (const rank of ["participation", "gold", "silver", "bronze"]) {
        const v = (raw.medal_slugs as Record<string, unknown>)[rank];
        clean[rank] = typeof v === "string" ? v.slice(0, 100) : "";
      }
      medalSlugs = JSON.stringify(clean);
    }

    execute(
      db,
      `INSERT INTO events (title, type, status, host_id, host_name, medal_slug, medal_slugs, fun_facts, featured, reward_description, submitter, registration_override, file_url, start_time, end_time, content)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.title || "",
        data.type || "weekly",
        data.status || "planning",
        hostId,
        data.host_name || "",
        data.medal_slug || "",
        medalSlugs,
        data.fun_facts || "[]",
        raw.featured ? 1 : 0,
        data.reward_description || "",
        data.submitter || "",
        Math.max(0, parseInt(data.registration_override) || 0),
        data.file_url || "",
        data.start_time || null,
        data.end_time || null,
        data.content || "",
      ]
    );

    const id = lastId(db);
    saveDbSync();

    const event = queryOne(db, "SELECT * FROM events WHERE id = ?", [id]);
    return ok(event);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "创建活动失败", 500);
  }
}
