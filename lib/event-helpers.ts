import type { EventStatus } from "@/types";

// 状态标签颜色映射
export function statusColor(status: EventStatus): string {
  switch (status) {
    case "planning": return "var(--mc-blue)";
    case "ongoing": return "var(--mc-green-dark)";
    case "ended": return "var(--mc-stone)";
    case "interrupted": return "var(--mc-red)";
    default: return "var(--mc-stone)";
  }
}

// 时间格式化：默认只显示日期；withTime=true 时精确到 时:分
export function formatEventTime(t: string | null, withTime = false): string {
  if (!t) return "—";
  const d = new Date(t);
  if (isNaN(d.getTime())) return t;
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (!withTime) return date;
  return `${date} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// ===== 活动文件（支持多文件）=====

export interface EventFile {
  name: string; // 展示名
  url: string;  // 下载地址
}

/**
 * 解析活动文件字段
 * - 兼容旧数据：单个 URL 字符串
 * - 新格式：JSON 数组 [{"name":"xxx","url":"https://..."}]
 * - 也兼容纯字符串数组 ["https://a","https://b"]
 */
export function parseEventFiles(fileUrl: string | null | undefined): EventFile[] {
  const raw = (fileUrl || "").trim();
  if (!raw) return [];
  if (raw.startsWith("[")) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return arr
          .map((f, i) => {
            if (typeof f === "string") return { name: f.split("/").pop() || `文件 ${i + 1}`, url: f };
            if (f && typeof f === "object") {
              return { name: f.name || f.url?.split("/").pop() || `文件 ${i + 1}`, url: f.url || "" };
            }
            return null;
          })
          .filter((f): f is EventFile => !!f && !!f.url);
      }
    } catch {
      /* 解析失败按单文件处理 */
    }
  }
  return [{ name: raw.split("/").pop() || "活动文件", url: raw }];
}
