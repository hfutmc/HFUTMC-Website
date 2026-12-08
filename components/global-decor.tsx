"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

// 全站共享的非关键悬浮/增强组件：统一懒加载为独立 chunk，减小首屏主 JS。
// 注意：`ssr: false` 只能用在 Client Component 中，因此这里用一个 client 包装组件承载。
const FloatingBubble = dynamic(() => import("./floating-bubble").then((m) => m.FloatingBubble), { ssr: false });
const UploadFloatBubble = dynamic(() => import("./upload-float-bubble").then((m) => m.UploadFloatBubble), { ssr: false });
const PhotoBackground = dynamic(() => import("./photo-background").then((m) => m.PhotoBackground), { ssr: false });
const ClickSound = dynamic(() => import("./click-sound").then((m) => m.ClickSound), { ssr: false });

const EVENT_LIST_ROUTES = new Set([
  "/weekly-events",
  "/festival-events",
  "/inter-school-events",
  "/offline-events",
  "/other-events",
]);

const PRESERVED_PUBLIC_ROUTES = new Set(["/", "/hfutmc", "/prize-pool"]);

function getPublicSection(pathname: string) {
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/members")) return "members";
  if (pathname.startsWith("/servers")) return "servers";
  if (pathname === "/events" || pathname === "/event-submission" || pathname.includes("-events")) return "events";
  if (["/login", "/register", "/edit-profile"].includes(pathname)) return "account";
  if (pathname === "/credits" || pathname === "/points-rules") return "points";
  if (pathname === "/prize-pool") return "prize";
  if (PRESERVED_PUBLIC_ROUTES.has(pathname)) return "preserved";
  return "content";
}

/** 全站装饰层：后台使用轻量模式，避免全屏粒子、鼠标光照和合影背景参与滚动合成。 */
export function GlobalDecor() {
  const pathname = usePathname();
  const isAdminRoute = pathname.startsWith("/admin");
  const isEventListRoute = EVENT_LIST_ROUTES.has(pathname);
  const publicSection = getPublicSection(pathname);
  const usePublicRefresh = !isAdminRoute && !PRESERVED_PUBLIC_ROUTES.has(pathname);

  useEffect(() => {
    document.documentElement.classList.add("mc-public-scroll");
    document.documentElement.dataset.mcScrollSection = publicSection;
    document.body.classList.toggle("mc-admin-performance", isAdminRoute);
    document.body.classList.toggle("mc-event-performance", isEventListRoute);
    document.body.classList.toggle("mc-public-refresh", usePublicRefresh);
    document.body.dataset.mcSection = publicSection;
    return () => {
      document.documentElement.classList.remove("mc-public-scroll");
      delete document.documentElement.dataset.mcScrollSection;
      document.body.classList.remove("mc-admin-performance");
      document.body.classList.remove("mc-event-performance");
      document.body.classList.remove("mc-public-refresh");
      delete document.body.dataset.mcSection;
    };
  }, [isAdminRoute, isEventListRoute, publicSection, usePublicRefresh]);

  return (
    <>
      <FloatingBubble />
      <UploadFloatBubble />
      {!isAdminRoute && <PhotoBackground />}
      <ClickSound />
    </>
  );
}
