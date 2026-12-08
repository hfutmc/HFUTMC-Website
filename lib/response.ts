import { NextResponse } from "next/server";

/**
 * 公开列表数据的缓存头：浏览器/CDN 缓存 60 秒，
 * 过期后 5 分钟内允许用旧数据立即响应、后台静默刷新（stale-while-revalidate）。
 * 只用于纯公开、无登录态差异的 GET 接口。
 */
export const PUBLIC_CACHE =
  "public, max-age=60, s-maxage=60, stale-while-revalidate=300";

/** 统一成功响应 */
export function ok<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json({ code: 0, message: "ok", data }, { status, headers });
}

/** 统一错误响应 */
export function err(message: string, status = 400) {
  return NextResponse.json({ code: -1, message, data: null }, { status });
}
