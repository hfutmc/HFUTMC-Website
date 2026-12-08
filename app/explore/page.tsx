import type { Metadata } from "next";
import { EventExplorer } from "@/components/event-explorer";

export const metadata: Metadata = { title: "探索活动 | HFUTMC" };

export default function ExplorePage() {
  return <EventExplorer />;
}
