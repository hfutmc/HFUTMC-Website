import { EventCategoryList } from "@/components/event-category-list";

export default function FestivalEventsPage() {
  return (
    <EventCategoryList
      type="festival"
      title="节日活动"
      emoji="trophy"
      desc="节日主题庆典活动，与成员一同欢度佳节。"
      slugPrefix="/festival-events"
    />
  );
}
