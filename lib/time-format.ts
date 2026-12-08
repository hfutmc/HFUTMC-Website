/**
 * 北京时间显示工具
 * SQLite 的 CURRENT_TIMESTAMP 存的是 UTC（字符串无时区标记）。
 * 直接 new Date(str) 会被浏览器按本地时区解析，导致显示偏差 8 小时。
 * 这里统一：按 UTC 解析 → 转成 Asia/Shanghai 时区输出。
 */

/** 把 SQLite UTC 时间字符串格式化为北京时间 */
export function formatBeijingTime(datetimeStr: string | null | undefined, withYear = true): string {
  if (!datetimeStr) return "—";
  const s = datetimeStr.includes("T") ? datetimeStr : datetimeStr.replace(" ", "T") + "Z";
  const d = new Date(s);
  if (isNaN(d.getTime())) return datetimeStr;
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  };
  if (withYear) opts.year = "numeric";
  return new Intl.DateTimeFormat("zh-CN", opts).format(d).replace(/\//g, "-");
}
