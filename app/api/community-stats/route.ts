import { getCommunityStats } from "@/lib/community-stats";
import { ok } from "@/lib/response";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok(await getCommunityStats(), 200, { "Cache-Control": "no-store" });
}
