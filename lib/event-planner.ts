import type { EventItem, EventType } from "@/types";

export type PlannedEvent = Pick<EventItem, "id" | "title" | "type" | "status" | "host_name" | "start_time" | "end_time">;

const routes: Record<EventType, string> = {
  weekly: "/weekly-events",
  festival: "/festival-events",
  "inter-school": "/inter-school-events",
  offline: "/offline-events",
  other: "/other-events",
};

export function eventHref(event: PlannedEvent) {
  return routes[event.type] + "/" + encodeURIComponent(event.title) + "?event=" + event.id;
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
function eventDate(value: string) {
  const iso = value.replace(" ", "T");
  if (dayPattern.test(iso)) return new Date(iso + "T00:00:00+08:00");
  return new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : iso + "+08:00");
}

export function calendarFile(event: PlannedEvent) {
  if (!event.start_time) return null;
  const start = eventDate(event.start_time);
  if (Number.isNaN(start.getTime())) return null;
  const end = event.end_time ? eventDate(event.end_time) : null;
  const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const allDay = dayPattern.test(event.start_time);
  const lastDay = event.end_time && dayPattern.test(event.end_time) && end && end >= start ? event.end_time : event.start_time;
  const nextDay = allDay ? new Date(Date.parse(lastDay) + 86400000).toISOString().slice(0, 10) : null;
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r\n|[\r\n]/g, "\\n").replace(/[;,]/g, "\\$&");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HFUTMC//Event Planner//ZH-CN", "BEGIN:VEVENT",
    "UID:hfutmc-event-" + event.id + "@hfutmc.cn", "DTSTAMP:" + stamp(new Date()),
    allDay ? "DTSTART;VALUE=DATE:" + event.start_time.replace(/-/g, "") : "DTSTART:" + stamp(start),
    nextDay ? "DTEND;VALUE=DATE:" + nextDay.replace(/-/g, "") : end && end > start ? "DTEND:" + stamp(end) : "",
    "SUMMARY:" + escape(event.title), "END:VEVENT", "END:VCALENDAR",
  ];
  const encoder = new TextEncoder();
  return lines.filter(Boolean).map((line) => {
    let folded = "";
    let bytes = 0;
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (bytes + size > 75) { folded += "\r\n "; bytes = 1; }
      folded += char;
      bytes += size;
    }
    return folded;
  }).join("\r\n") + "\r\n";
}
