"use client";

import { useEffect, useState } from "react";
import { fetcher } from "@/lib";

// 模块级缓存：同一会话只拉一次标签颜色表
let colorsCache: Record<string, string> | null = null;
let colorsCachedAt = 0;
const COLOR_CACHE_TTL = 60_000;
const cacheWaiters: ((c: Record<string, string>) => void)[] = [];

function ensureColors(): Promise<Record<string, string>> {
  if (colorsCache && Date.now() - colorsCachedAt < COLOR_CACHE_TTL) return Promise.resolve(colorsCache);
  return new Promise((resolve) => {
    cacheWaiters.push(resolve);
    if (cacheWaiters.length > 1) return; // 已有请求在途
    fetcher<{ colors: Record<string, string> }>("/api/settings/member-tags", { cache: "no-store" })
      .then((d) => {
        colorsCache = d.colors || {};
        colorsCachedAt = Date.now();
        while (cacheWaiters.length) cacheWaiters.shift()!(colorsCache!);
      })
      .catch(() => {
        colorsCache = {};
        while (cacheWaiters.length) cacheWaiters.shift()!(colorsCache!);
      });
  });
}

// 像素标签徽章：颜色来自后台「标签颜色」管理（可自定义），未配置用内置默认色
export function TagBadge({ tag, color }: { tag: string; color?: string }) {
  const [bg, setBg] = useState<string>(color || "");

  useEffect(() => {
    if (color) return; // 外部显式指定颜色时优先
    let alive = true;
    ensureColors().then((colors) => {
      if (alive && colors[tag]) setBg(colors[tag]);
    });
    return () => { alive = false; };
  }, [tag, color]);

  // 无颜色时给一个中性底，避免透明
  const backgroundColor = bg || "var(--mc-stone)";
  const isLight = backgroundColor === "var(--mc-gold)";

  return (
    <span
      className="mc-tag"
      style={{ backgroundColor, color: isLight ? "var(--mc-text)" : "#fff" }}
    >
      {tag}
    </span>
  );
}

// 供管理页等一次性获取颜色表（带缓存）
export async function fetchTagColors(): Promise<Record<string, string>> {
  return ensureColors();
}
