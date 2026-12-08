"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { CalendarOutlined, CheckOutlined, ClockCircleOutlined, ControlOutlined, CrownOutlined, GiftOutlined, HomeOutlined, PaperClipOutlined, SearchOutlined, TeamOutlined, TrophyOutlined } from "@ant-design/icons";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { eventHref } from "@/lib/event-planner";
import { useRouter } from "next/navigation";
import { fetcher, useAuth } from "@/lib";
import { EVENT_STATUS_LABEL } from "@/types";
import { formatEventTime } from "@/lib/event-helpers";
import { PlayerChip } from "@/components/player-chip";
import { MedalIcon } from "@/components/medal-icon";
import type { EventItem, EventType } from "@/types";

// 页面空闲后预取勋章预览 chunk，兼顾列表首屏体积与第一次点击的响应速度。
const loadMedalPreviewModal = () => import("@/components/medal-preview-modal").then((m) => m.MedalPreviewModal);
const MedalPreviewModal = dynamic(loadMedalPreviewModal, { ssr: false });

const EventRegistrationModal = dynamic(() => import("@/components/event-registration-modal").then((m) => ({ default: m.EventRegistrationModal })));

interface Props {
  type: EventType;
  title: string;
  /** 分类图标 key（仅此处是客户端组件，图标在内部渲染，避免 RSC 实例化无 "use client" 的 icons 组件）；非 key 的字符串按原样显示 */
  emoji: string;
  desc: string;
  slugPrefix: string; // 详情页前缀，如 "/weekly-events"
}

// 分类图标映射：分类页只传 key，这里在客户端组件内部创建图标元素（非 key 的字符串按原样显示）
const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  control: <ControlOutlined />,
  trophy: <TrophyOutlined />,
  crown: <CrownOutlined />,
  team: <TeamOutlined />,
  home: <HomeOutlined />,
};

const CATEGORY_LINKS = [
  ["周常", "/weekly-events"],
  ["节日", "/festival-events"],
  ["联谊", "/inter-school-events"],
  ["线下", "/offline-events"],
  ["其他", "/other-events"],
] as const;

const CARD_BG = "/imgs/合影轮播图/NR8AVjViQ1FBMk5UUXlNVE0xTlROZWU3VnBQbE5uRWchIQUAcXVuZ3o!.webp";
const INITIAL_CARD_COUNT = 12;
const CARD_BATCH_SIZE = 9;
const STATUS_HEX: Record<string, string> = {
  planning: "#4a90d9",
  ongoing: "#8bba4a",
  ended: "#8b907d",
  interrupted: "#c4534f",
};
const MBS = ["1.5rem", "2rem", "1.75rem", "2.5rem", "1.5rem", "2rem", "1.75rem", "2.25rem"];

/** 分类活动列表页：双列卡片展示该分类下所有活动，卡片内可直接报名/评分/评论，点击卡片进入详情路由（按活动名） */
export function EventCategoryList({ type, title, emoji, desc, slugPrefix }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const [items, setItems] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(INITIAL_CARD_COUNT);
  // 列表筛选：活动名 / 主持人 / 时间范围（date 输入值形如 YYYY-MM-DD）
  const [filters, setFilters] = useState({ keyword: "", host: "", timeFrom: "", timeTo: "" });
  // 当前点击的勋章预览（medalKey + 名称），非空时弹出模态框
  const [preview, setPreview] = useState<{ key: string; title: string } | null>(null);
  // 报名弹窗（渲染在卡片之外，避免嵌套链接冒泡问题）
  const [regFor, setRegFor] = useState<EventItem | null>(null);
  // 我已报名的活动 id 集合（报名按钮状态用）
  const [myRegIds, setMyRegIds] = useState<Set<number>>(new Set());
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadMedalPreviewModal(); }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const load = useCallback(async (requestId: number) => {
    try {
      const sp = new URLSearchParams({ type, page: "1", page_size: "50" });
      if (filters.keyword.trim()) sp.set("keyword", filters.keyword.trim());
      if (filters.host.trim()) sp.set("host", filters.host.trim());
      if (filters.timeFrom) sp.set("time_from", filters.timeFrom);
      if (filters.timeTo) sp.set("time_to", filters.timeTo);
      const data = await fetcher<{ items: EventItem[] }>(`/api/events?${sp.toString()}`);
      if (requestId !== requestSeq.current) return;
      setItems(data.items || []);
      setVisibleCount(INITIAL_CARD_COUNT);
    } catch {
      if (requestId !== requestSeq.current) return;
      setItems([]);
      setVisibleCount(INITIAL_CARD_COUNT);
    } finally {
      if (requestId === requestSeq.current) setLoading(false);
    }
  }, [type, filters]);

  // 登录后加载我的报名集合
  useEffect(() => {
    if (!user) return;
    fetcher<{ items: { event_id: number }[] }>("/api/events/my/registrations")
      .then((d) => setMyRegIds(new Set((d.items || []).map((r) => r.event_id))))
      .catch(() => {});
  }, [user]);

  // 筛选条件变化时重新加载（文字输入轻微防抖，避免每敲一个字都请求）
  useEffect(() => {
    const requestId = ++requestSeq.current;
    const t = setTimeout(() => {
      setLoading(true);
      void load(requestId);
    }, 320);
    return () => clearTimeout(t);
  }, [load]);

  function resetFilters() {
    setFilters({ keyword: "", host: "", timeFrom: "", timeTo: "" });
  }

  // 活动图片只在列表数据变化时解析一次，避免筛选输入造成重复 JSON.parse。
  const photoById = useMemo(() => {
    const map = new Map<number, string>();
    items.forEach((item) => {
      try {
        const urls = JSON.parse((item as EventItem & { image_urls?: string }).image_urls || "[]");
        if (Array.isArray(urls) && typeof urls[0] === "string" && urls[0]) map.set(item.id, urls[0]);
      } catch { /* 使用默认图 */ }
    });
    return map;
  }, [items]);

  const activeFilterCount = Object.values(filters).filter((value) => value.trim()).length;

  function renderBackdrop(item: EventItem, eager = false) {
    const src = photoById.get(item.id) || CARD_BG;
    const canOptimize = src.startsWith("/");

    if (canOptimize) {
      return (
        <Image
          src={src}
          alt=""
          aria-hidden="true"
          fill
          sizes="(max-width: 760px) 100vw, (max-width: 1280px) 50vw, 568px"
          quality={72}
          priority={eager}
          fetchPriority={eager ? "high" : "auto"}
          className="event-card__backdrop"
        />
      );
    }

    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="event-card__backdrop"
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        decoding="async"
      />
    );
  }

  function onRegistered(ev: EventItem) {
    // 报名成功：更新报名数 + 加入我的报名集合
    setItems((arr) => arr.map((e) => (e.id === ev.id ? { ...e, registration_count: e.registration_count + 1 } : e)));
    setMyRegIds((prev) => new Set(prev).add(ev.id));
  }

  // ===== 卡片共享片段 =====

  // 顶部状态条：分类 emoji + 状态徽章（随状态变色）+ 含文件标签（有活动文件时显示，样式与状态标签一致）
  // extraTags：额外标签（如头条卡的金色「头条」标签），渲染在状态徽章左侧
  function renderStatusBar(item: EventItem, sc: string, extraTags?: React.ReactNode) {
    return (
      <div
        className="flex items-center justify-between gap-2 px-3 py-1"
        style={{ background: `linear-gradient(90deg, ${sc}cc, ${sc}55 55%, transparent)` }}
      >
        <span className="text-sm" aria-hidden>{CATEGORY_ICONS[emoji] ?? emoji}</span>
        <div className="flex items-center gap-1.5">
          {extraTags}
          {item.file_url && (
            <span className="mc-tag text-xs" style={{ backgroundColor: "#5a8f3c", color: "#fff" }} title="该活动包含可下载文件">
              <PaperClipOutlined /> 含文件
            </span>
          )}
          {item.ai_score != null && (
            <span
              className="mc-tag text-xs"
              style={{ backgroundColor: "#8a6d1f", color: "#fff" }}
              title={`AI 综合评分 ${Math.round(item.ai_score)} / 100（由玩家评论综合生成）`}
            >
              AI {Math.round(item.ai_score)}
            </span>
          )}
          <span className="mc-tag text-xs" style={{ backgroundColor: sc, color: "#fff" }}>
            {EVENT_STATUS_LABEL[item.status]}
          </span>
        </div>
      </div>
    );
  }

  // 主体信息：主持/投稿 + 奖励 + 勋章 + meta（标签文字与玩家名同字号，整体协调）
  function renderBody(item: EventItem) {
    return (
      <>
        {/* 主持者 / 投稿人（玩家资料组件，头像 + 名字都放大） */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" style={{ color: "#c6d2b4" }}>
          <span className="flex items-center gap-1">
            <span className="text-sm">主持</span>
            <PlayerChip player={item.host_name} size={26} nameClass="text-sm" nameStyle={{ color: "#e8eede" }} linkable={false} />
          </span>
          <span className="opacity-40">|</span>
          <span className="flex items-center gap-1">
            <span className="text-sm">投稿</span>
            <PlayerChip player={item.submitter} size={26} nameClass="text-sm" nameStyle={{ color: "#e8eede" }} linkable={false} />
          </span>
        </div>

        {/* 活动奖励 */}
        <div className="mt-2 text-sm" style={{ color: "#c6d2b4" }}>
          <span className="text-sm"><GiftOutlined /> 奖励：</span>
          {item.reward_description || "暂无奖励说明"}
        </div>

        {/* 勋章：参与章 + 名次章（呼吸光晕；点击弹窗预览大图） */}
        {item.medal_slug && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {([
              ["participation", "参与章"],
              ["gold", "名次章(金)"],
              ["silver", "名次章(银)"],
              ["bronze", "名次章(铜)"],
            ] as const).map(([rank, rankTitle]) => (
              <button
                key={rank}
                type="button"
                title={`查看${rankTitle}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setPreview({ key: `${item.medal_slug}:${rank}`, title: rankTitle });
                }}
                className="event-medal transition-transform hover:scale-125 active:scale-95"
              >
                <MedalIcon medalKey={`${item.medal_slug}:${rank}`} title={rankTitle} size={40} />
              </button>
            ))}
            <span className="text-sm" style={{ color: "#a9b894" }}>奖励勋章</span>
          </div>
        )}

        {/* 底部 meta 信息（日期已移至卡片右上角邮戳；仅保留报名人数文字提示 + 含文件标记） */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" style={{ color: "#a9b894" }}>
          <span><TeamOutlined /> 共 {item.registration_count} 人报名</span>
          {item.file_url && <span><PaperClipOutlined /> 含活动文件</span>}
        </div>
      </>
    );
  }

  // 操作区：报名 / 查看详情（点击不触发卡片跳转，避免与报名等交互冲突）
  function renderActions(item: EventItem) {
    return (
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border-t-2 px-3 py-2.5"
        style={{ borderColor: "rgba(242,246,234,0.15)", background: "rgba(10,18,6,0.45)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="mc-btn text-xs"
          disabled={item.status === "ended" || item.status === "interrupted"}
          onClick={() => setRegFor(item)}
          title={myRegIds.has(item.id) ? "你已报名该活动" : "报名参加"}
        >
          {myRegIds.has(item.id) ? (<><CheckOutlined /> 已报名</>) : "报名参加"}
        </button>
        <Link
          href={eventHref(item)}
          className="mc-btn mc-btn-dark text-xs"
          onClick={(e) => e.stopPropagation()}
        >
          查看详情 →
        </Link>
      </div>
    );
  }

  // 卡片本身可进入详情，但内部按钮和详情链接保持独立交互，避免 <a> 嵌套导致水合错误。
  function cardInteractionProps(item: EventItem) {
    const open = () => router.push(eventHref(item));
    return {
      role: "link" as const,
      tabIndex: 0,
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        const target = event.target as HTMLElement;
        if (target.closest("a, button, input, textarea, select, [role='button']")) return;
        open();
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        open();
      },
    };
  }

  // 头条活动卡片：竖排海报卡，顶部状态条带金色「头条」标签（后台可设置，最多 3 个，列表页一行排列）
  function renderFeatureCard(item: EventItem, idx: number) {
    const sc = STATUS_HEX[item.status] || "#8b907d";
    return (
      <article
        key={item.id}
        {...cardInteractionProps(item)}
        className="mc-panel block overflow-hidden event-card md:min-w-0 md:flex-1"
        style={{
          backgroundColor: "#10180c",
          animationDelay: `${Math.min(idx * 0.05, 0.6)}s`,
          "--glow": `0 0 0 2px ${sc}88, 0 0 24px ${sc}33`,
          "--tilt": "0deg",
          "--drop": "0px",
        } as React.CSSProperties}
      >
        {renderBackdrop(item, idx === 0)}
        <span aria-hidden className="mc-pin" />
        {renderStatusBar(
          item,
          sc,
          <span className="mc-tag text-xs" style={{ backgroundColor: "#ffd75e", color: "#1a2313", fontWeight: "bold" }}>
            ⭐ 头条
          </span>
        )}
        {/* 海报图区（背景照片已铺满整卡，这里只叠时间标签与渐变压暗，避免同一张照片重复出现） */}
        <div className="relative overflow-hidden" style={{ height: "8.5rem" }}>
          <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${sc}22, transparent 42%, rgba(10,18,6,0.94))` }} />
          <span
            className="mc-tag absolute right-3 top-3 text-xs tabular-nums"
            style={{ background: "rgba(10,18,6,0.72)", borderColor: "rgba(255,255,255,0.4)", color: "#eef3e0" }}
          >
            <ClockCircleOutlined /> {formatEventTime(item.start_time)}
          </span>
        </div>
        <div className="flex-1 p-4">
          <h2 className="mc-title text-lg" style={{ color: "#f2f6ea" }}>{item.title}</h2>
          {renderBody(item)}
        </div>
        {renderActions(item)}
      </article>
    );
  }

  return (
    <main className={`event-list-shell event-list-shell--${type} mx-auto max-w-[88rem] px-4 py-6 sm:px-6 sm:py-9`}>
      {/* 分类标题区 */}
      <section className="event-list-hero">
        <div className="event-list-hero__icon" aria-hidden>{CATEGORY_ICONS[emoji] ?? emoji}</div>
        <div className="event-list-hero__copy">
          <Link href="/events" className="event-list-hero__back">← 返回活动总览</Link>
          <div className="flex items-center gap-3">
          <div>
            <h1 className="mc-title text-2xl text-mc-text">{title}</h1>
              <p className="mt-1 text-sm text-mc-text-light">{desc}</p>
            </div>
          </div>
        </div>
        <nav className="event-list-hero__nav" aria-label="切换活动分类">
          {CATEGORY_LINKS.map(([label, href]) => <Link key={href} href={href} className={href === slugPrefix ? "is-active" : ""}>{label}</Link>)}
        </nav>
      </section>

      {/* 筛选面板：活动名 / 主持人 / 时间范围 */}
      <section className="event-filter-bar">
        <div className="event-filter-bar__title">
          <div><b>筛选活动</b></div>
          <em>{loading ? "检索中" : `${items.length} 项结果`}{activeFilterCount > 0 ? ` · ${activeFilterCount} 个条件` : ""}</em>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-xs text-mc-text-light"><SearchOutlined /> 活动名</span>
            <input
              type="text"
              value={filters.keyword}
              onChange={(e) => setFilters((f) => ({ ...f, keyword: e.target.value }))}
              placeholder="按活动名搜索"
              className="event-filter-input w-44"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-mc-text-light"><TeamOutlined /> 主持人</span>
            <input
              type="text"
              value={filters.host}
              onChange={(e) => setFilters((f) => ({ ...f, host: e.target.value }))}
              placeholder="按主持人筛选"
              className="event-filter-input w-44"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-mc-text-light"><CalendarOutlined /> 开始日期</span>
            <input
              type="date"
              value={filters.timeFrom}
              onChange={(e) => setFilters((f) => ({ ...f, timeFrom: e.target.value }))}
              className="event-filter-input"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-mc-text-light"><CalendarOutlined /> 结束日期</span>
            <input
              type="date"
              value={filters.timeTo}
              onChange={(e) => setFilters((f) => ({ ...f, timeTo: e.target.value }))}
              className="event-filter-input"
            />
          </label>
          <button type="button" className="mc-btn mc-btn-stone text-xs" onClick={resetFilters}>重置</button>
        </div>
      </section>

      {loading ? (
        <div className="event-list-loading">
          <span className="event-list-loading__scan" />
          <span className="mc-title text-sm text-mc-text">
            加载中<span className="mc-loading-dot">.</span><span className="mc-loading-dot" style={{ animationDelay: "0.2s" }}>.</span><span className="mc-loading-dot" style={{ animationDelay: "0.4s" }}>.</span>
          </span>
        </div>
      ) : items.length === 0 ? (
        <div className="event-list-empty">
          <span aria-hidden>□</span>
          <h2>这一页还没有新任务</h2>
          <p>暂无{title}，可以换个筛选条件，或成为第一个活动发起者。</p>
          <Link href="/event-submission" className="mc-btn">投稿活动 →</Link>
        </div>
      ) : (
        (() => {
          // 头条活动（featured=1，最多 3 个）独占一行排列；无头条时保留原单条头条海报逻辑
          const featuredList = items.filter((i) => Number((i as any).featured) === 1).slice(0, 3);
          const hasFeatured = featuredList.length > 0;
          const hero = hasFeatured ? null : items[0];
          const rest = hasFeatured ? items.filter((i) => !featuredList.includes(i)) : items.slice(1);
          const leadCount = hasFeatured ? featuredList.length : hero ? 1 : 0;
          const visibleRest = rest.slice(0, Math.max(0, visibleCount - leadCount));
          const hasMore = visibleRest.length < rest.length;
          return (
            <div className="mc-board">
              <div className="event-board-heading">
                <div><span>LIVE MISSION BOARD</span><b>{title}</b></div>
                <p><i /> 数据已同步 · {items.length} EVENTS</p>
              </div>
              {/* ===== 头条活动区：弹性布局，无论 1~3 个头条都等宽占满整行（窄屏纵向堆叠） ===== */}
              {hasFeatured ? (
                <div className="flex flex-col gap-5 md:flex-row">
                  {featuredList.map((f, idx) => renderFeatureCard(f, idx))}
                </div>
              ) : (
                /* 无头条设置时：默认取列表第一项作为头条海报（跨全宽横排置顶） */
                hero && (() => {
                  const heroSc = STATUS_HEX[hero.status] || "#8b907d";
                  return (
                    <article
                      key={hero.id}
                      {...cardInteractionProps(hero)}
                      className="mc-panel block overflow-hidden event-card"
                      style={{
                        backgroundColor: "#10180c",
                        animationDelay: "0s",
                        "--glow": `0 0 0 2px ${heroSc}88, 0 0 24px ${heroSc}33`,
                        "--tilt": "0deg",
                        "--drop": "0px",
                      } as React.CSSProperties}
                    >
                      {renderBackdrop(hero, true)}
                      <span aria-hidden className="mc-pin" />
                      {/* 头条标签置于卡片头部（状态条内），金色更显目 */}
                      {renderStatusBar(
                        hero,
                        heroSc,
                        <span className="mc-tag text-xs" style={{ backgroundColor: "#ffd75e", color: "#1a2313", fontWeight: "bold" }}>
                          ⭐ 头条
                        </span>
                      )}
                      <div className="md:flex">
                        <div className="relative hidden min-h-[180px] overflow-hidden md:block md:w-2/5 md:shrink-0">
                          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, transparent 25%, rgba(10,18,6,0.92))" }} />
                        </div>
                        <div className="flex-1 p-4">
                          <h2 className="mc-title" style={{ color: "#f2f6ea", fontSize: "1.35rem" }}>
                            {hero.title}
                          </h2>
                          {renderBody(hero)}
                        </div>
                      </div>
                      {renderActions(hero)}
                    </article>
                  );
                })()
              )}

              {/* ===== 便利贴墙：其余活动（瀑布流——CSS 多列自动填满整行，无右侧空白；旋转/海报高度各不相同，上下错落） ===== */}
              {visibleRest.length > 0 && (
                <div className="mt-7 gap-6 sm:columns-2 xl:columns-3">
                  {visibleRest.map((item, j) => {
                  const sc = STATUS_HEX[item.status] || "#8b907d";
                  return (
                    <div key={item.id} className="break-inside-avoid" style={{ marginBottom: MBS[j % MBS.length] }}>
                      <article
                        {...cardInteractionProps(item)}
                        className="mc-panel block overflow-hidden event-card event-catalog-card"
                        style={{
                          backgroundColor: "#10180c",
                          "--event-accent": sc,
                        } as React.CSSProperties}
                      >
                        {renderBackdrop(item)}
                        <span aria-hidden className="mc-pin" />
                        {renderStatusBar(item, sc)}
                        {/* 海报图区（高度随机 → 大小不一；背景照片已铺满整卡，这里只叠标题/时间/渐变压暗，避免同一张照片重复出现） */}
                        <div className="event-poster relative overflow-hidden">
                          <div
                            className="absolute inset-0"
                            style={{ background: `linear-gradient(180deg, ${sc}22, transparent 42%, rgba(10,18,6,0.94))` }}
                          />
                          <h2 className="mc-title absolute inset-x-0 bottom-0 p-3" style={{ color: "#f2f6ea", fontSize: "1.05rem" }}>
                            {item.title}
                          </h2>
                          <span
                            className="mc-tag absolute right-2 top-2 text-lg"
                            style={{ background: "rgba(10,18,6,0.72)", borderColor: "rgba(255,255,255,0.4)", color: "#eef3e0" }}
                          >
                            <ClockCircleOutlined /> {formatEventTime(item.start_time)}
                          </span>
                        </div>
                        <div className="flex-1 p-4">{renderBody(item)}</div>
                        {renderActions(item)}
                      </article>
                    </div>
                  );
                })}
                </div>
              )}
              {hasMore && (
                <div className="event-list-more">
                  <button
                    type="button"
                    className="mc-btn mc-btn-stone"
                    onClick={() => setVisibleCount((current) => Math.min(items.length, current + CARD_BATCH_SIZE))}
                  >
                    加载更多活动
                  </button>
                </div>
              )}
            </div>
          );
        })()
      )}

      {/* 勋章预览模态框 */}
      {preview && (
        <MedalPreviewModal
          medalKey={preview.key}
          title={preview.title}
          onClose={() => setPreview(null)}
        />
      )}

      {/* 报名弹窗（渲染在卡片链接之外） */}
      {regFor && (
        <EventRegistrationModal
          event={regFor}
          onClose={() => setRegFor(null)}
          onRegistered={() => { onRegistered(regFor); setRegFor(null); }}
        />
      )}
    </main>
  );
}
