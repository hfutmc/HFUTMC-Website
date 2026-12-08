import { notFound } from "next/navigation";
import { getDb, queryOne, queryValue, queryAll } from "@/lib/db";
import type { EventDetail } from "@/types";
import { EventNameDetail } from "@/components/event-name-detail";

export default async function InterSchoolEventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ event?: string | string[] }>;
}) {
  const { slug } = await params;
  const title = decodeURIComponent(slug);
  const { event: requested } = await searchParams;
  const id = typeof requested === "string" && /^\d+$/.test(requested) && Number.isSafeInteger(Number(requested)) ? Number(requested) : null;
  if (requested !== undefined && !id) notFound();
  const db = await getDb();

  const event = queryOne(
    db,
    `SELECT e.*, COALESCE(NULLIF(e.host_name, ''),u.littleskin_id) AS host_name
     FROM events e
     LEFT JOIN users u ON e.host_id = u.id
     WHERE e.title = ? AND e.type = ? AND (? IS NULL OR e.id = ?) AND e.deleted_at IS NULL
     ORDER BY e.id LIMIT 1`,
    [title, "inter-school", id, id],
  );

  if (!event) {
    notFound();
  }

  const regCount = queryValue<number>(
    db,
    "SELECT COUNT(*) as cnt FROM registrations WHERE event_id = ?",
    [event.id],
  ) || 0;

  // 参与玩家：报名该活动的玩家（注册用户优先显示 Minecraft 用户名；游客/手动添加的用 littleskin_id）
  const players = queryAll(
    db,
    `SELECT COALESCE(NULLIF(p.minecraft_username, ''), u.littleskin_id, NULLIF(r.littleskin_id, '')) AS name
     FROM registrations r
     LEFT JOIN users u ON r.user_id = u.id AND u.deleted_at IS NULL
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE r.event_id = ?
     ORDER BY r.created_at ASC`,
    [event.id],
  ).map((r) => r.name);

  let winners: number[] = [];
  try {
    winners = JSON.parse(event.winners || "[]");
  } catch {
    winners = [];
  }

  const detail = {
    event: {
      ...event,
      content: event.content || "",
      submitter: event.submitter || "",
      file_url: event.file_url || "",
      winners,
    },
    registration_count: regCount,
    players,
    winners,
  } as unknown as EventDetail;

  return <EventNameDetail detail={detail} backHref="/inter-school-events" backLabel="返回多校联谊活动列表" />;
}
