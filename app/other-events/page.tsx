import { EventCategoryList } from "@/components/event-category-list";

export default function OtherEventsPage() {
  return (
    <EventCategoryList
      type="other"
      title="其他活动"
      emoji="crown"
      desc="未归入上述分类的其他社区活动。"
      slugPrefix="/other-events"
    />
  );
}
