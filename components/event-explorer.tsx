"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CalendarOutlined, CompassOutlined, StarFilled, StarOutlined } from "@ant-design/icons";
import { fetcher } from "@/lib/fetcher";
import { calendarFile, eventHref, type PlannedEvent } from "@/lib/event-planner";
import { EVENT_STATUS_LABEL, EVENT_TYPE_LABEL, type EventListResp } from "@/types";

const storageKey = "hfutmc-event-plan-v1";
const emptyFilters = { keyword: "", host: "", type: "", status: "", time_from: "", time_to: "", sort: "" };
const pageSize = 12;

function getSaved(): PlannedEvent[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(value) ? value.filter((item) =>
      item && typeof item.id === "number" && typeof item.title === "string" && Object.prototype.hasOwnProperty.call(EVENT_TYPE_LABEL, item.type)) : [];
  } catch { return []; }
}

export function EventExplorer() {
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"browse" | "saved">("browse");
  const [saved, setSaved] = useState<PlannedEvent[]>([]);
  const [result, setResult] = useState<EventListResp>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const sync = () => setSaved(getSaved());
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    Object.entries(filters).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()); });
    setLoading(true);
    setError(false);
    fetcher<EventListResp>("/api/events?" + params).then((data) => {
      if (active) setResult(data);
    }).catch(() => {
      if (active) setError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [filters, page, retry]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setFilters({ ...draft });
  }

  function toggle(event: PlannedEvent) {
    const current = getSaved();
    const next = current.some(({ id }) => id === event.id)
      ? current.filter(({ id }) => id !== event.id)
      : [{ id: event.id, title: event.title, type: event.type, status: event.status, host_name: event.host_name, start_time: event.start_time, end_time: event.end_time }, ...current];
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setStorageError(false);
    } catch { setStorageError(true); }
  }

  function download(event: PlannedEvent) {
    const contents = calendarFile(event);
    if (!contents) return;
    const url = URL.createObjectURL(new Blob([contents], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "hfutmc-event-" + event.id + ".ics";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const showingSaved = view === "saved";
  const items = showingSaved ? saved : result?.items ?? [];
  const pageCount = Math.max(1, Math.ceil((result?.total ?? 0) / pageSize));
  const wrongDates = !!(draft.time_from && draft.time_to && draft.time_from > draft.time_to);

  return (
    <div className="event-explorer">
      <header className="event-explorer__hero mc-panel">
        <div><CompassOutlined aria-hidden="true" /><h1>探索活动</h1><p>按名称、主持人或日期查找活动，安排下一次联机。</p></div>
        <Link className="mc-btn" href="/event-submission">投稿活动</Link>
      </header>
      <div className="event-explorer__views" aria-label="活动视图">
        <button type="button" aria-pressed={!showingSaved} onClick={() => setView("browse")}>全部活动</button>
        <button type="button" aria-pressed={showingSaved} onClick={() => setView("saved")}>我的计划（{saved.length}）</button>
      </div>
      {!showingSaved ? (
        <form className="event-explorer__filters mc-panel" onSubmit={submit}>
          <label>活动名称<input type="search" value={draft.keyword} onChange={(e) => setDraft({ ...draft, keyword: e.target.value })} /></label>
          <label>主持人<input type="search" value={draft.host} onChange={(e) => setDraft({ ...draft, host: e.target.value })} /></label>
          <label>分类<select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
            <option value="">不限分类</option>{Object.entries(EVENT_TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>状态<select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
            <option value="">不限状态</option>{Object.entries(EVENT_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>起始日期<input type="date" value={draft.time_from} onChange={(e) => setDraft({ ...draft, time_from: e.target.value })} /></label>
          <label>截止日期<input type="date" value={draft.time_to} onChange={(e) => setDraft({ ...draft, time_to: e.target.value })} /></label>
          <label>排序与时段<select value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: e.target.value })}>
            <option value="">默认排序</option><option value="upcoming">即将开始或正在进行</option>
            <option value="registrations">报名人数</option><option value="likes">点赞数</option>
          </select></label>
          {wrongDates && <p role="alert">截止日期不能早于起始日期。</p>}
          <div className="event-explorer__actions">
            <button className="mc-btn" disabled={wrongDates}>筛选活动</button>
            <button type="button" className="mc-btn mc-btn-stone" onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); }}>重置</button>
          </div>
        </form>
      ) : <p>计划保存在当前浏览器。导出日历后，可在日历应用中设置提醒。</p>}
      {storageError && <p role="alert">浏览器存储不可用，未能更新活动计划。</p>}
      <p role="status">{showingSaved ? `已保存 ${saved.length} 场活动` : loading ? "正在加载活动…" : error ? "活动加载失败" : `找到 ${result?.total ?? 0} 场活动`}</p>
      {!showingSaved && !loading && error && <button className="mc-btn" onClick={() => setRetry(retry + 1)}>重试</button>}
      {(showingSaved || (!loading && !error)) && (
        items.length ? <ul className="event-explorer__grid">
          {items.map((event) => {
            const selected = saved.some(({ id }) => id === event.id);
            return <li className="mc-panel event-explorer__card" key={event.id}>
              <span>{EVENT_TYPE_LABEL[event.type]} · {EVENT_STATUS_LABEL[event.status]}</span>
              <h2><Link href={eventHref(event)}>{event.title}</Link></h2>
              <p>{event.start_time?.slice(0, 10) || "时间待定"}{event.host_name ? ` · ${event.host_name}` : ""}</p>
              <div className="event-explorer__actions">
                <button type="button" aria-pressed={selected} onClick={() => toggle(event)}>{selected ? <StarFilled /> : <StarOutlined />} {selected ? "移出计划" : "加入计划"}</button>
                {event.start_time && <button type="button" onClick={() => download(event)}><CalendarOutlined /> 导出日历</button>}
              </div>
            </li>;
          })}
        </ul> : <p className="mc-panel event-explorer__empty">{showingSaved ? "还没有活动计划。可从全部活动中添加。" : "没有找到符合条件的活动，试试调整筛选条件。"}</p>
      )}
      {!showingSaved && !loading && !error && pageCount > 1 && (
        <nav className="event-explorer__actions" aria-label="活动分页">
          <button className="mc-btn" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button>
          <span>{page} / {pageCount}</span>
          <button className="mc-btn" type="button" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>下一页</button>
        </nav>
      )}
    </div>
  );
}
