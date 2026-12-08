/**
 * 冰糖 AI 网站内容吸收
 *
 * POST /api/admin/ai-absorb
 *   自动抓取网站所有重要页面的文本内容，存入 site_content 表
 *   冰糖问答时会自动引用这些内容
 *
 * GET /api/admin/ai-absorb
 *   返回已吸收的页面列表及状态
 *
 * DELETE /api/admin/ai-absorb
 *   清除所有已吸收的内容
 */

import { NextRequest } from "next/server";
import { getDb, queryAll, execute, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";

/** 需要吸收的网站页面路由 */
const CRITICAL_ROUTES = [
  { route: "/hfutmc",          title: "社区简介" },
  { route: "/events",           title: "“合”你一起活动集" },
  { route: "/weekly-events",    title: "周常活动列表" },
  { route: "/festival-events",  title: "节日活动列表" },
  { route: "/inter-school-events", title: "多校联谊活动列表" },
  { route: "/offline-events",   title: "线下活动列表" },
  { route: "/other-events",     title: "其他活动列表" },
  { route: "/prize-pool",       title: "积分市场" },
  { route: "/event-submission", title: "活动投稿" },
  { route: "/members",          title: "成员列表" },
];

/** 从 HTML 中提取纯文本 */
function extractText(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, "")  // 去掉导航
    .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, "")
    .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, "")
    .replace(/<[^>]+>/g, " ")                      // 去掉所有标签
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")                           // 合并空白
    .trim();
}

/** 抓取页面内容 */
async function fetchPage(route: string): Promise<string> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const url = `${baseUrl}${route}`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "BingtangAI/1.0 (Site Absorber)" },
    });
    if (!res.ok) return "";
    const html = await res.text();
    return extractText(html).substring(0, 8000); // 每页最多 8000 字符
  } catch {
    return "";
  }
}

// GET — 查看已吸收内容状态
export async function GET(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();
    const items = queryAll(
      db,
      "SELECT id, route, title, chars, absorbed_at FROM site_content ORDER BY id",
    );

    return ok({
      items,
      total_pages: items.length,
      total_chars: items.reduce((sum: number, r: any) => sum + (r.chars || 0), 0),
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "获取吸收状态失败", 500);
  }
}

// POST — 执行吸收
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();

    // 清空旧数据
    execute(db, "DELETE FROM site_content");

    const results: Array<{ route: string; title: string; chars: number }> = [];

    for (const page of CRITICAL_ROUTES) {
      const text = await fetchPage(page.route);
      const chars = text.length;

      if (text) {
        execute(db,
          "INSERT INTO site_content (route, title, content, chars) VALUES (?, ?, ?, ?)",
          [page.route, page.title, text, chars],
        );
      }

      results.push({ route: page.route, title: page.title, chars });
    }

    saveDbSync();

    return ok({
      message: `吸收完成：${results.filter((r) => r.chars > 0).length}/${results.length} 个页面`,
      results,
      total_chars: results.reduce((s, r) => s + r.chars, 0),
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "内容吸收失败", 500);
  }
}

// DELETE — 清除已吸收内容
export async function DELETE(req: NextRequest) {
  try {
    requireAdmin(req);
    const db = await getDb();
    execute(db, "DELETE FROM site_content");
    saveDbSync();
    return ok({ message: "已清除所有吸收的内容" });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "清除失败", 500);
  }
}
