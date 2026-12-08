import { EventCategoryList } from "@/components/event-category-list";

export default function OfflineEventsPage() {
  return (
    <EventCategoryList
      type="offline"
      title="线下活动"
      emoji="home"
      desc="线下面基、聚会等线下社区活动。"
      slugPrefix="/offline-events"
    />
  );
}
