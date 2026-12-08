import { getDb, queryOne } from "@/lib/db";

export interface CommunityStats {
  members: number;
  events: number;
  servers: number;
}

export async function getCommunityStats(): Promise<CommunityStats> {
  const row = queryOne(await getDb(), `
    SELECT
      (SELECT COUNT(*) FROM profiles p LEFT JOIN users u ON p.user_id = u.id WHERE u.deleted_at IS NULL) AS members,
      (SELECT COUNT(*) FROM events WHERE deleted_at IS NULL) AS events,
      (SELECT COUNT(*) FROM servers WHERE deleted_at IS NULL) AS servers
  `);
  if (!row) throw new Error("Community counts were unavailable");
  return { members: row.members, events: row.events, servers: row.servers };
}
