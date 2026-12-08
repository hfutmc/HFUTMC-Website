import { NextRequest } from "next/server";
import { getDb, queryOne, queryAll, queryValue, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser, requireAdmin } from "@/lib/api-auth";
import { sanitizeStrings } from "@/lib/sanitize";

async function body(req: NextRequest) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const db = await getDb();
    const { id } = await params;

    const event = queryOne(
      db,
      `SELECT e.*, COALESCE(NULLIF(e.host_name, ''), u.littleskin_id) AS host_name
       FROM events e
       LEFT JOIN users u ON e.host_id = u.id
       WHERE e.id = ? AND e.deleted_at IS NULL`,
      [id]
    );

    if (!event) return err("活动不存在", 404);

    const regCount = queryValue<number>(
      db,
      "SELECT COUNT(*) as cnt FROM registrations WHERE event_id = ?",
      [id]
    ) || 0;

    let winners: number[] = [];
    try {
      winners = JSON.parse(event.winners || "[]");
    } catch {
      winners = [];
    }

    // 参与玩家：报名该活动的玩家（注册用户优先显示 Minecraft 用户名；游客/手动添加的用 littleskin_id）
    const players = queryAll(
      db,
      `SELECT COALESCE(NULLIF(p.minecraft_username, ''), u.littleskin_id, NULLIF(r.littleskin_id, '')) AS name
       FROM registrations r
       LEFT JOIN users u ON r.user_id = u.id AND u.deleted_at IS NULL
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE r.event_id = ?
       ORDER BY r.created_at ASC`,
      [id]
    ).map((r) => r.name);

    // 当前用户是否已报名（评论权限判断用）
    const currentUser = getAuthUser(req);
    let current_registered = false;
    if (currentUser) {
      current_registered = !!queryOne(db, "SELECT id FROM registrations WHERE event_id = ? AND user_id = ?", [id, currentUser.user_id]);
    }

    return ok({
      event: {
        ...event,
        content: event.content || "",
        winners,
        // 勋章分槽位设置：{participation|gold|silver|bronze: slug}，供详情页按档位展示勋章
        medal_slugs: (() => {
          try {
            const obj = JSON.parse(event.medal_slugs || "{}");
            return obj && typeof obj === "object" ? obj : {};
          } catch {
            return {};
          }
        })(),
      },
      registration_count: regCount,
      winners,
      players,
      current_registered,
    });
  } catch (e: any) {
    return err(e.message || "获取活动详情失败", 500);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const existing = queryOne(db, "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing) return err("活动不存在", 404);

    const raw = await body(req);
    const data = sanitizeStrings(raw, [
      "title", "reward_description", "content", "submitter", "host_name", "medal_slug", "fun_facts",
    ], 20000);
    const updates: string[] = [];
    const updateParams: any[] = [];

    if (raw.featured !== undefined) {
      // 头条标记（数字，不走文本 sanitize）
      // 兼容旧库：该列可能因 dev server 未重启而尚未添加，先幂等补列再更新，避免整个请求 500
      try { execute(db, "ALTER TABLE events ADD COLUMN featured INTEGER NOT NULL DEFAULT 0"); } catch {}
      // 头条最多 3 个：勾选时校验当前已有头条数量（不含自身）
      if (raw.featured) {
        const cnt = queryValue<number>(
          db,
          "SELECT COUNT(*) AS cnt FROM events WHERE deleted_at IS NULL AND featured = 1 AND id != ?",
          [id]
        ) || 0;
        if (cnt >= 3) return err("头条活动最多设置 3 个，请先取消其他活动的头条", 400);
      }
      updates.push("featured = ?");
      updateParams.push(raw.featured ? 1 : 0);
    }

    if (data.title !== undefined) {
      updates.push("title = ?");
      updateParams.push(data.title);
    }
    if (data.medal_slug !== undefined) {
      updates.push("medal_slug = ?");
      updateParams.push(data.medal_slug);
    }
    if (raw.medal_slugs !== undefined) {
      // 勋章分槽位设置：仅保留 4 个档位键，值为字符串 slug
      const ms = raw.medal_slugs && typeof raw.medal_slugs === "object" ? raw.medal_slugs : {};
      const clean: Record<string, string> = {};
      for (const rank of ["participation", "gold", "silver", "bronze"]) {
        const v = (ms as Record<string, unknown>)[rank];
        clean[rank] = typeof v === "string" ? v.slice(0, 100) : "";
      }
      updates.push("medal_slugs = ?");
      updateParams.push(JSON.stringify(clean));
    }
    if (data.fun_facts !== undefined) {
      updates.push("fun_facts = ?");
      updateParams.push(data.fun_facts);
    }
    if (data.type !== undefined) {
      updates.push("type = ?");
      updateParams.push(data.type);
    }
    if (data.status !== undefined) {
      updates.push("status = ?");
      updateParams.push(data.status);
    }
    if (data.host_name !== undefined) {
      updates.push("host_name = ?");
      updateParams.push(data.host_name);
    }
    if (data.registration_total !== undefined) {
      // 报名总数 = 真实报名 + 覆盖值；保存总数时反推覆盖值
      const real = queryValue<number>(
        db,
        "SELECT COUNT(*) FROM registrations WHERE event_id = ?",
        [id]
      ) || 0;
      updates.push("registration_override = ?");
      updateParams.push(Math.max(0, (parseInt(data.registration_total) || 0) - real));
    }
    if (data.reward_description !== undefined) {
      updates.push("reward_description = ?");
      updateParams.push(data.reward_description);
    }
    if (data.submitter !== undefined) {
      updates.push("submitter = ?");
      updateParams.push(data.submitter);
    }
    if (data.file_url !== undefined) {
      updates.push("file_url = ?");
      updateParams.push(data.file_url);
    }
    if (data.start_time !== undefined) {
      updates.push("start_time = ?");
      updateParams.push(data.start_time);
    }
    if (data.end_time !== undefined) {
      updates.push("end_time = ?");
      updateParams.push(data.end_time);
    }
    if (data.content !== undefined) {
      updates.push("content = ?");
      updateParams.push(data.content);
    }
    if (data.winners !== undefined) {
      updates.push("winners = ?");
      updateParams.push(JSON.stringify(data.winners));
    }
    if (data.image_urls !== undefined) {
      // 净化图片 URL 列表，防止注入
      const safeUrls = JSON.stringify(data.image_urls);
      updates.push("image_urls = ?");
      updateParams.push(typeof data.image_urls === "string" ? data.image_urls : safeUrls);
    }

    if (updates.length > 0) {
      updates.push("updated_at = CURRENT_TIMESTAMP");
      execute(db, `UPDATE events SET ${updates.join(", ")} WHERE id = ?`, [...updateParams, id]);
      saveDbSync();
    }

    const updated = queryOne(
      db,
      `SELECT e.*, COALESCE(NULLIF(e.host_name, ''), u.littleskin_id) AS host_name
       FROM events e
       LEFT JOIN users u ON e.host_id = u.id
       WHERE e.id = ?`,
      [id]
    );

    return ok(updated);
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "更新活动失败", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const { id } = await params;

    const existing = queryOne(db, "SELECT * FROM events WHERE id = ? AND deleted_at IS NULL", [id]);
    if (!existing) return err("活动不存在", 404);

    execute(db, "UPDATE events SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
    saveDbSync();

    return ok({ message: "已删除" });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "删除活动失败", 500);
  }
}
