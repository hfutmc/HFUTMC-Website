"use client";

import { useEffect, useState, useCallback, useRef, type ComponentType } from "react";
import dynamic from "next/dynamic";
import { SettingOutlined } from "@ant-design/icons";
import { useAuth, fetcher } from "@/lib";
import { LoadingBox } from "@/components/admin/admin-shared";

// 各标签页按需加载：后台首屏只下载当前 tab 的代码，切换时才加载对应 chunk。
// 下载期间显示 LoadingBox，避免切换标签时白屏/卡顿（chunk 首次加载需几秒）
// 泛型保留组件的 props 类型（如 isSuperAdmin），避免 dynamic 推断丢失
function lazyTab<T extends ComponentType<any>>(loader: () => Promise<T>) {
  return dynamic(loader, { ssr: false, loading: () => <LoadingBox /> });
}
const EventTab = lazyTab(() => import("@/components/admin/event-tab").then((m) => m.EventTab));
const PrizeTab = lazyTab(() => import("@/components/admin/prize-tab").then((m) => m.PrizeTab));
const SubmissionTab = lazyTab(() => import("@/components/admin/submission-tab").then((m) => m.SubmissionTab));
const ModerationTab = lazyTab(() => import("@/components/admin/moderation-tab").then((m) => m.ModerationTab));
const LogTab = lazyTab(() => import("@/components/admin/log-tab").then((m) => m.LogTab));
const AiTuningTab = lazyTab(() => import("@/components/admin/ai-tuning-tab").then((m) => m.AiTuningTab));
const UploadTab = lazyTab(() => import("@/components/admin/upload-tab").then((m) => m.UploadTab));
const GalleryTab = lazyTab(() => import("@/components/admin/gallery-tab").then((m) => m.GalleryTab));
const MemberTagsTab = lazyTab(() => import("@/components/admin/member-tags-tab").then((m) => m.MemberTagsTab));
const MemberTab = lazyTab(() => import("@/components/admin/member-tab").then((m) => m.MemberTab));
const SettingsTab = lazyTab(() => import("@/components/admin/settings-tab").then((m) => m.SettingsTab));
const FeishuActivitySync = lazyTab(() => import("@/components/admin/feishu-activity-sync").then((m) => m.FeishuActivitySync));
const SiteHealthTab = lazyTab(() => import("@/components/admin/site-health-tab").then((m) => m.SiteHealthTab));
const ServerTab = lazyTab(() => import("@/components/admin/server-tab").then((m) => m.ServerTab));

type Tab = "events" | "servers" | "prizes" | "submissions" | "moderation" | "logs" | "ai-tuning" | "uploads" | "gallery" | "member-tags" | "members" | "settings" | "site-health";

// 后台标签页顺序（可自定义，默认即此顺序）
const DEFAULT_ORDER: Tab[] = [
  "events", "servers", "prizes", "submissions", "moderation", "logs",
  "ai-tuning", "uploads", "gallery", "member-tags", "members", "settings", "site-health",
];
const TAB_LABELS: Record<Tab, string> = {
  events: "活动管理",
  servers: "服务器管理",
  prizes: "资产管理",
  submissions: "投稿管理",
  moderation: "审核",
  logs: "操作日志",
  "ai-tuning": "冰糖调教",
  uploads: "文件上传",
  gallery: "合影轮播",
  "member-tags": "标签管理",
  members: "成员管理",
  settings: "站点设置",
  "site-health": "网站健康",
};

export default function AdminPage() {
  const { user, isAdmin, loading } = useAuth();
  const [tab, setTab] = useState<Tab>("events");
  const [pendingCount, setPendingCount] = useState(0);
  // 标签页顺序（长按拖动排序，松手自动保存）
  const [order, setOrder] = useState<Tab[]>(DEFAULT_ORDER);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderMsg, setOrderMsg] = useState("");
  // 拖动排序状态
  const [dragKey, setDragKey] = useState<Tab | null>(null);
  const tabsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const orderRef = useRef<Tab[]>(DEFAULT_ORDER); // 与 order state 同步，拖动中实时读取
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 保持 orderRef 与 order 同步
  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  // 拉取自定义顺序（未配置时用默认）
  const loadOrder = useCallback(async () => {
    try {
      const d = await fetcher<{ order: Tab[] }>("/api/settings/admin-tabs");
      if (d.order?.length) setOrder(d.order);
    } catch { /* 用默认顺序 */ }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const timer = window.setTimeout(() => { void loadOrder(); }, 0);
    return () => window.clearTimeout(timer);
  }, [isAdmin, loadOrder]);

  // 拉取待审核小红点
  useEffect(() => {
    if (!isAdmin) return;
    fetcher<{ total_pending: number }>("/api/admin/moderation")
      .then((d) => setPendingCount(d.total_pending || 0))
      .catch(() => {});
  }, [isAdmin, tab]); // 每次切 tab 也拉一次

  // 保存顺序（拖动结束后调用）
  async function saveOrder(ordered: Tab[]) {
    setSavingOrder(true);
    setOrderMsg("");
    try {
      await fetcher("/api/settings/admin-tabs", { method: "PUT", body: JSON.stringify({ order: ordered }) });
      setOrderMsg("✓ 标签顺序已保存");
    } catch {
      setOrderMsg("✗ 保存失败，请重试");
    } finally {
      setSavingOrder(false);
    }
    setTimeout(() => setOrderMsg(""), 2500);
  }

  // 长按 500ms 进入拖动状态
  function onTabPointerDown(key: Tab, e: React.PointerEvent) {
    const el = e.currentTarget;
    const pointerId = e.pointerId;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      setDragKey(key);
      setOrderMsg("");
      // 捕获指针：后续 move/up 持续派发到当前按钮
      el.setPointerCapture?.(pointerId);
    }, 500);
  }

  // 拖动中：指针越过某 tab 中点时，把拖动的 tab 插入到该位置
  function onTabPointerMove(e: React.PointerEvent) {
    if (!dragKey) return;
    const arr = orderRef.current;
    const from = arr.indexOf(dragKey);
    if (from < 0) return;
    let insertAt = arr.length - 1;
    for (let i = 0; i < arr.length; i++) {
      const el = tabsRef.current[arr[i]];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left + r.width / 2) {
        insertAt = i;
        break;
      }
    }
    const next = arr.filter((k) => k !== dragKey);
    if (from < insertAt) insertAt -= 1;
    insertAt = Math.max(0, Math.min(next.length, insertAt));
    next.splice(insertAt, 0, dragKey);
    orderRef.current = next;
    setOrder(next);
  }

  // 松手：结束拖动并保存新顺序
  function onTabPointerUp() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (dragKey) {
      saveOrder(orderRef.current);
      setDragKey(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel p-8 text-center">
          <span className="mc-title text-sm text-mc-text">
            加载中<span className="mc-loading-dot">.</span><span className="mc-loading-dot" style={{ animationDelay: "0.2s" }}>.</span><span className="mc-loading-dot" style={{ animationDelay: "0.4s" }}>.</span>
          </span>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel p-8 text-center">
          <h1 className="mc-title mb-4 text-xl text-mc-red">无权访问</h1>
          <p className="text-sm text-mc-text-light">该页面仅限管理员访问。</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mc-admin mx-auto max-w-[88rem] p-6">
      <div className="mc-panel admin-command-hero mb-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="admin-command-icon"><SettingOutlined /></div>
            <div>
              <div className="admin-command-kicker">管理控制台 / 校内运营</div>
              <h1 className="mc-title mt-1 text-xl text-mc-text">管理界面</h1>
              <p className="mt-1 text-xs text-mc-text-light">集中管理活动、投稿、成员、积分资产与站点内容</p>
            </div>
          </div>
          <div className="admin-system-status"><span /> 系统在线</div>
        </div>
      </div>

      <div className="mc-panel admin-tab-rail mb-6 p-3">
        <label className="mb-3 grid gap-1 text-sm sm:hidden">
          跳转到管理栏目
          <select className="mc-input min-h-11 w-full text-base" value={tab} onChange={(event) => setTab(event.target.value as Tab)}>
            {order.map((key) => (
              <option key={key} value={key}>
                {TAB_LABELS[key]}{key === "moderation" && pendingCount > 0 ? `（${pendingCount} 项待审）` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {order.map((k) => (
            <button
              key={k}
              ref={(el) => { tabsRef.current[k] = el; }}
              onPointerDown={(e) => onTabPointerDown(k, e)}
              onPointerMove={onTabPointerMove}
              onPointerUp={onTabPointerUp}
              onClick={() => { if (!dragKey) setTab(k); }}
              title="长按可拖动排序"
              className="mc-btn admin-tab-button border text-xs"
              data-active={tab === k ? "true" : undefined}
              data-dragging={dragKey === k ? "true" : undefined}
            >
              {TAB_LABELS[k]}
              {k === "moderation" && pendingCount > 0 && (
                <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-mc-red px-1 text-xs text-white">{pendingCount}</span>
              )}
            </button>
          ))}
        </div>
        <div className="mt-1 text-xs text-mc-text-light">
          提示：长按标签页即可拖动排序，松手后自动保存{savingOrder ? "（保存中…）" : ""}
          {orderMsg && <span className="ml-2 text-mc-text">{orderMsg}</span>}
        </div>
      </div>

      <section className="admin-workspace">
        {tab === "events" && <>
          {user?.role === "super_admin" && <FeishuActivitySync />}
          <EventTab />
        </> }
        {tab === "servers" && <ServerTab />}
        {tab === "prizes" && <PrizeTab isSuperAdmin={user?.role === "super_admin"} />}
        {tab === "submissions" && <SubmissionTab />}
        {tab === "moderation" && <ModerationTab />}
        {tab === "logs" && <LogTab />}
        {tab === "ai-tuning" && <AiTuningTab />}
        {tab === "uploads" && <UploadTab />}
        {tab === "gallery" && <GalleryTab />}
        {tab === "member-tags" && <MemberTagsTab />}
        {tab === "members" && <MemberTab isSuperAdmin={user?.role === "super_admin"} />}
        {tab === "settings" && <SettingsTab />}
        {tab === "site-health" && (user?.role === "super_admin" ? <SiteHealthTab /> : <p>仅超级管理员可查看网站健康。</p>)}
      </section>
    </div>
  );
}
