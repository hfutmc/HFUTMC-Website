import type { ApiResponse } from "@/types/api";

const TOKEN_KEY = "hfut_mc_token";

// ===== 请求级内存缓存 =====
// 同一 URL + 方法在 TTL 内只请求一次，路由切换时避免重复加载
interface CacheEntry {
  data: unknown;
  ts: number;
}
const CACHE_TTL = 60_000; // 60 秒
const cache = new Map<string, CacheEntry>();

function cacheKey(url: string, method: string): string {
  return `${method}:${url}`;
}

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.ts < CACHE_TTL) {
    return entry.data as T;
  }
  cache.delete(key);
  return null;
}

function setCache<T>(key: string, data: T): void {
  cache.set(key, { data, ts: Date.now() });
}

/** 清除所有缓存（登录/登出后调用） */
export function clearFetcherCache(): void {
  cache.clear();
}

// 读取本地 token
export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
}

// 统一请求封装，自动携带 JWT，带超时 + 内存缓存
// options.timeoutMs 可放宽超时（AI 对话等长耗时接口需要）
export async function fetcher<T>(
  url: string,
  init?: RequestInit,
  options?: { timeoutMs?: number }
): Promise<T> {
  const method = init?.method || "GET";

  // GET 请求检查缓存（cache: "no-store" 时绕过，用于评论等需要实时数据的接口）
  if (method === "GET" && init?.cache !== "no-store") {
    const hit = getCached<T>(cacheKey(url, method));
    if (hit !== null) return hit;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "bypass-tunnel-reminder": "1",
    ...(init?.headers as Record<string, string>),
  };

  const token = getToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  // 默认 8 秒超时，防止请求 hang 住导致页面卡死
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 8000);

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, signal: controller.signal });
  } catch (e) {
    clearTimeout(timer);
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new Error("请求超时，请检查网络或后端服务");
    }
    throw new Error(e instanceof Error ? e.message : "网络请求失败");
  }
  clearTimeout(timer);

  // 非 JSON 或网络错误
  if (!res.ok) {
    let message = `请求失败: ${res.status} ${res.statusText}`;
    try {
      const body: ApiResponse = await res.json();
      if (body.message) message = body.message;
    } catch {
      // 忽略解析失败
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  const body: ApiResponse<T> = await res.json();
  if (body.code !== 0) {
    throw new Error(body.message || "请求失败");
  }

  // 写操作成功后清空全部缓存：保证后续 GET 一定能拉到最新数据（如后台增删改后即时刷新）
  if (method !== "GET") {
    cache.clear();
  }

  // GET 请求写入缓存（no-store 时跳过，避免污染需要实时的数据）
  if (method === "GET" && init?.cache !== "no-store") {
    setCache(cacheKey(url, method), body.data);
  }

  return body.data;
}

// 文件上传（multipart，不设 Content-Type，由浏览器自动设置 boundary）
export async function uploadFile<T>(
  url: string,
  file: File | Blob,
  field = "avatar"
): Promise<T> {
  const headers: Record<string, string> = {
    "bypass-tunnel-reminder": "1",
  };
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const form = new FormData();
  // Blob 无 name 时给个默认文件名，否则服务端取不到文件名
  form.append(field, file, (file as File).name || "file.png");

  const res = await fetch(url, { method: "POST", headers, body: form });
  if (!res.ok) {
    let message = `上传失败: ${res.status}`;
    try {
      const body: ApiResponse = await res.json();
      if (body.message) message = body.message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const body: ApiResponse<T> = await res.json();
  if (body.code !== 0) throw new Error(body.message || "上传失败");
  return body.data;
}
