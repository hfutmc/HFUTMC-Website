import { ok } from "@/lib/response";
import { getDb, queryValue } from "@/lib/db";

export async function GET() {
  try {
    const db = await getDb();
    const database = queryValue<number>(db, "SELECT 1") === 1 ? "ready" : "unavailable";
    return ok(
      {
        status: database === "ready" ? "ok" : "degraded",
        database,
        uptime_seconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      database === "ready" ? 200 : 503,
      { "Cache-Control": "no-store" },
    );
  } catch {
    return Response.json(
      { success: false, data: { status: "unavailable", database: "unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
