"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { PictureOutlined } from "@ant-design/icons";
import type { GalleryPhoto } from "./gallery-modal";

// 相册模态框只在点击时才加载（独立 chunk），不拖累首屏
const GalleryModal = dynamic(() => import("./gallery-modal").then((m) => m.GalleryModal), { ssr: false });

// 轮播切换间隔（毫秒）
const BG_INTERVAL = 10000;
// 切图淡出时长需与 globals.css 中 body.bg-fading 的 transition 匹配
const FADE_MS = 220;
const DEFAULT_BACKGROUND = "/imgs/ui/community-bg-1280.webp";

function backgroundUrl(url: string) {
  return url === "/imgs/大合照-bg.jpg" ? DEFAULT_BACKGROUND : url;
}
// footer 高度测量失败时的兜底值（px）
const FALLBACK_FOOTER_H = 208;

/**
 * 背景合影轮播 + 悬浮相册：
 * - 页面背景用 /api/gallery 的图片轮播（--bg-img + bg-fading 淡入淡出）
 * - 左下角相册按钮固定悬浮在 footer 顶部边框上方
 * - 点击相册打开巨型模态框（GalleryModal）轮播预览 + 文字说明 + 缩略图导航
 */
export function PhotoBackground() {
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [bgIndex, setBgIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [footerH, setFooterH] = useState(FALLBACK_FOOTER_H);

  // 切换背景图：先淡出旧图，换图后再淡入（避免加载中闪白）
  const switchBg = useCallback((url: string) => {
    const img = new Image();
    img.fetchPriority = "low";
    img.decoding = "async";
    const commit = () => {
      document.body.classList.add("bg-fading");
      setTimeout(() => {
        document.body.style.setProperty("--bg-img", `url("${backgroundUrl(url)}")`);
        requestAnimationFrame(() => document.body.classList.remove("bg-fading"));
      }, FADE_MS);
    };
    img.onload = () => {
      img.decode().then(commit).catch(commit);
    };
    img.src = backgroundUrl(url);
  }, []);

  // 拉取合影列表并设置初始背景（走浏览器 HTTP 缓存，响应带 PUBLIC_CACHE 60s）
  useEffect(() => {
    let cancelled = false;
    let fallbackTimer: number | undefined;
    let idleHandle: number | undefined;
    const loadGallery = () => {
      fetch("/api/gallery", { cache: "force-cache" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((json) => {
          if (cancelled) return;
          const items = (json?.data?.items || []) as GalleryPhoto[];
          setPhotos(items);
          if (items.length > 0) {
            const pinnedIndex = items.findIndex((p) => p.is_pinned === 1);
            const startIndex = pinnedIndex >= 0 ? pinnedIndex : 0;
            setBgIndex(startIndex);
            if (backgroundUrl(items[startIndex].image_url) !== DEFAULT_BACKGROUND || document.body.style.getPropertyValue("--bg-img")) {
              switchBg(items[startIndex].image_url);
            }
          }
        })
        .catch(() => {
          if (!cancelled) setPhotos((prev) => (prev.length ? prev : []));
        });
    };

    // Give the first page load priority over slideshow assets.
    const scheduleGallery = () => {
      if ("requestIdleCallback" in window) {
        idleHandle = window.requestIdleCallback(loadGallery, { timeout: 1800 });
      } else {
        fallbackTimer = globalThis.setTimeout(loadGallery, 900) as unknown as number;
      }
    };
    if (document.readyState === "complete") scheduleGallery();
    else window.addEventListener("load", scheduleGallery, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", scheduleGallery);
      if (idleHandle !== undefined) window.cancelIdleCallback(idleHandle);
      if (fallbackTimer !== undefined) globalThis.clearTimeout(fallbackTimer);
    };
  }, [switchBg]);

  // 背景定时轮播（存在后台固定的常驻背景图时则不轮播）
  useEffect(() => {
    if (photos.length < 2) return;
    if (photos.some((p) => p.is_pinned === 1)) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setBgIndex((i) => {
        const next = (i + 1) % photos.length;
        switchBg(photos[next].image_url);
        return next;
      });
    }, BG_INTERVAL);
    return () => clearInterval(t);
  }, [photos, switchBg]);

  // 浏览器空闲时预解码下一张，轮播触发时通常可直接从解码缓存合成。
  useEffect(() => {
    if (photos.length < 2 || photos.some((p) => p.is_pinned === 1)) return;
    const next = photos[(bgIndex + 1) % photos.length];
    let cancelled = false;
    let idleHandle: number | undefined;
    const preload = () => {
      if (cancelled || document.visibilityState !== "visible") return;
      const image = new Image();
      image.decoding = "async";
      image.fetchPriority = "low";
      image.src = backgroundUrl(next.image_url);
      image.decode().catch(() => {});
    };
    if ("requestIdleCallback" in window) {
      idleHandle = window.requestIdleCallback(preload, { timeout: 2500 });
    } else {
      idleHandle = globalThis.setTimeout(preload, 600) as unknown as number;
    }
    return () => {
      cancelled = true;
      if (idleHandle === undefined) return;
      if ("cancelIdleCallback" in window) window.cancelIdleCallback(idleHandle);
      else globalThis.clearTimeout(idleHandle);
    };
  }, [bgIndex, photos]);

  // 组件卸载时清理 body 上的类名（避免残留 fade 状态）
  useEffect(() => {
    return () => {
      document.body.classList.remove("bg-fading");
    };
  }, []);

  // 测量 footer 高度：相册按钮的 bottom 跟随 footer 顶部边框（接触）
  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer) return;
    const update = () => setFooterH(footer.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(footer);
    return () => ro.disconnect();
  }, []);

  function openGallery() {
    setOpen(true);
  }

  useEffect(() => {
    window.addEventListener("hfutmc:open-gallery", openGallery);
    return () => window.removeEventListener("hfutmc:open-gallery", openGallery);
  }, []);

  return (
    <>
      {/* 独立固定背景层：避免 body::before 位于 body 背景之下而被完全遮住。 */}
      <div className="mc-photo-background" aria-hidden="true" />
      {/* 悬浮相册：固定在 footer 顶部边框上方，悬停显示「查看合影集」提示 */}
      <button
        aria-label="查看合影集"
        title="查看合影集"
        onClick={openGallery}
        className="mc-gallery-trigger group fixed left-4 z-[60] flex h-12 w-12 items-center justify-center transition-all duration-150 hover:-translate-y-1"
        style={{
          bottom: footerH + 8,
          background: "var(--mc-bg-panel)",
          border: "2px solid var(--mc-text)",
          boxShadow:
            "inset 0 3px 0 rgba(255,255,255,0.55), inset 0 -3px 0 rgba(0,0,0,0.18), 4px 4px 0 var(--mc-shadow)",
          color: "var(--mc-green-light)",
        }}
      >
        <PictureOutlined aria-hidden="true" className="text-xl" />
        {/* 文字提示：悬停/聚焦时浮现在按钮右侧 */}
        <span
          className="pointer-events-none absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap rounded-sm px-2 py-1 text-xs opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus:opacity-100"
          style={{
            background: "var(--mc-bg-panel)",
            border: "2px solid var(--mc-text)",
            color: "var(--mc-text)",
            boxShadow: "4px 4px 0 var(--mc-shadow)",
          }}
        >
          查看合影集
        </span>
      </button>

      {/* 巨型模态框：轮播预览 + 文字说明 + 缩略图导航 */}
      {open && photos.length > 0 && (
        <GalleryModal
          photos={photos}
          initialIndex={bgIndex}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
