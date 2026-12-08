import { EventCategoryList } from "@/components/event-category-list";

export default function WeeklyEventsPage() {
  return (
    <EventCategoryList
      type="weekly"
      title="周常活动"
      emoji="control"
      desc="每周固定开展的社区小游戏活动，按时报名即可参与。"
      slugPrefix="/weekly-events"
    />
  );
}
