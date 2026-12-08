import { NextRequest } from "next/server";
import { getDb, queryAll, queryValue, lastId, execute, saveDbSync } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { requireSuperAdmin, AuthError } from "@/lib/api-auth";
import { sanitizeStrings, sanitizeText } from "@/lib/sanitize";

async function body(req: NextRequest) { try { return await req.json(); } catch { return {}; } }

// 后台输入框以「换行/逗号分隔」文本提交兑换码，而种子数据与发奖逻辑（grant/buy）都按 JSON 数组读取。
// 统一规整为 JSON 数组字符串，避免新建的数字奖品在发放时 JSON.parse 失败、兑换码永远为空。
function normalizeCdkCodes(input: unknown): string {
  const text = typeof input === "string" ? input.trim() : "";
  if (!text) return "[]";
  if (text.startsWith("[")) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) {
        return JSON.stringify(arr.map((v) => sanitizeText(v, 200)).filter(Boolean));
      }
    } catch {
      // 不是合法 JSON，按文本分隔处理
    }
  }
  return JSON.stringify(
    text.split(/[\r\n,]+/).map((s) => sanitizeText(s, 200)).filter(Boolean)
  );
}

export async function GET(req: NextRequest) {
  try {
    const db = await getDb();
    const { searchParams } = new URL(req.url);

    // 非数字参数会让 parseInt 得到 NaN，直接进 LIMIT/OFFSET 会整条 SQL 报错，这里回落到默认值
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const page_size = Math.max(1, parseInt(searchParams.get("page_size") || "20") || 20);
    const category = searchParams.get("category");
    const type = searchParams.get("type");

    let whereClause = "WHERE deleted_at IS NULL";
    const whereParams: any[] = [];

    if (category) {
      whereClause += " AND category = ?";
      whereParams.push(category);
    }
    if (type) {
      whereClause += " AND type = ?";
      whereParams.push(type);
    }

    const total = queryValue<number>(db, `SELECT COUNT(*) FROM prize_inventory ${whereClause}`, whereParams) || 0;
    const offset = (page - 1) * page_size;

    const items = queryAll(
      db,
      `SELECT * FROM prize_inventory ${whereClause} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...whereParams, page_size, offset]
    );

    return ok({ items, total, page, page_size }, 200, {
      "Cache-Control": PUBLIC_CACHE,
    });
  } catch (e: any) {
    return err(e.message || "获取奖品列表失败");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = requireSuperAdmin(req);
    const db = await getDb();

    const b = sanitizeStrings(await body(req), [
      "name", "sponsor", "image_url",
    ], 2000);
    const name = b.name;
    if (!name) return err("奖品名称不能为空");

    const type = b.type || "digital";
    const category = b.category || "other";
    const total_quantity = b.total_quantity ?? 1;
    const remaining_quantity = total_quantity;
    const image_url = b.image_url || "";
    const sponsor = b.sponsor || "";
    const cdk_codes = normalizeCdkCodes(b.cdk_codes);

    execute(db,
      `INSERT INTO prize_inventory (name, type, category, total_quantity, remaining_quantity, image_url, sponsor, cdk_codes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, type, category, total_quantity, remaining_quantity, image_url, sponsor, cdk_codes]
    );

    const id = lastId(db);
    saveDbSync();

    const prize = { id, name, type, category, total_quantity, remaining_quantity, image_url, sponsor, cdk_codes };
    return ok(prize, 201);
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "创建奖品失败");
  }
}
