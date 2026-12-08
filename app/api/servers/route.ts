import { NextRequest } from "next/server";
import { getDb, queryAll, lastId, execute, saveDbSync } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { readServerChanges } from "@/lib/server-fields";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

export async function GET(req: NextRequest) {
  try {
    const db = await getDb();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");

    let sql = "SELECT * FROM servers WHERE deleted_at IS NULL";
    const params: any[] = [];

    if (type) {
      sql += " AND type = ?";
      params.push(type);
    }

    sql += " ORDER BY sort_order ASC, id ASC";

    const items = queryAll(db, sql, params);
    return ok({ items }, 200, { "Cache-Control": PUBLIC_CACHE });
  } catch (e: any) {
    return err(e.message || "获取服务器列表失败");
  }
}

export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();

    const parsed = readServerChanges(await body(req), true);
    if (parsed.error) return err(parsed.error);
    const b = parsed.data;
    const name = b.name;
    if (!name) return err("服务器名称不能为空");

    const type = b.type;
    if (!type) return err("服务器类型不能为空");

    const status = b.status || "online";
    const address = b.address || "";
    const description = b.description || "";
    const version = b.version || "";
    const max_players = b.max_players ?? 20;
    const online_count = b.online_count ?? 0;
    const image_url = b.image_url || "";
    const sort_order = b.sort_order ?? 0;

    execute(db,
      `INSERT INTO servers (name, type, status, address, description, version, max_players, online_count, image_url, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, type, status, address, description, version, max_players, online_count, image_url, sort_order]
    );

    const id = lastId(db);
    saveDbSync();

    const server = {
      id,
      name,
      type,
      status,
      address,
      description,
      version,
      max_players,
      online_count,
      image_url,
      sort_order,
    };

    return ok(server, 201);
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "创建服务器失败");
  }
}
