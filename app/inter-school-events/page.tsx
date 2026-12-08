import { EventCategoryList } from "@/components/event-category-list";

export default function InterSchoolEventsPage() {
  return (
    <EventCategoryList
      type="inter-school"
      title="多校联谊活动"
      emoji="team"
      desc="联合其他高校 MC 社区举办的联谊活动。"
      slugPrefix="/inter-school-events"
    />
  );
}
