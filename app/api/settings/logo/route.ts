import { NextResponse } from "next/server";
import { getDb, queryOne } from "@/lib/db";

// GET /api/settings/logo — 公共接口：获取社区 logo（无则空串，前端回退默认图）
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    const row = queryOne(db, "SELECT value FROM settings WHERE key = 'logo_url'");
    return NextResponse.json({ code: 0, data: { logo_url: row?.value || "" } });
  } catch {
    return NextResponse.json({ code: 0, data: { logo_url: "" } });
  }
}
