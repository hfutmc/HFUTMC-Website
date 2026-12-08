/** 去除所有 HTML 标签和危险注入模式，防止 XSS */
const HTML_TAG_RE = /<[^>]*>/gi;
const DANGEROUS_ATTR_RE = /(?:javascript|data):|on\w+\s*=/gi;

export function sanitizeText(input: unknown, maxLen = 5000): string {
  if (typeof input !== "string") return "";
  return input
    .replace(HTML_TAG_RE, "")
    .replace(DANGEROUS_ATTR_RE, "")
    .trim()
    .slice(0, maxLen);
}

/** 批量净化字符串字段 */
export function sanitizeStrings<T extends Record<string, unknown>>(
  obj: T,
  fields: string[],
  maxLen = 5000,
): T {
  for (const field of fields) {
    if (typeof obj[field] === "string") {
      (obj as Record<string, unknown>)[field] = sanitizeText(obj[field], maxLen);
    }
  }
  return obj;
}
