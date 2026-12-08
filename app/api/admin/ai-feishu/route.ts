/**
 * 冰糖飞书知识库对接（仅管理员）
 *
 * GET  /api/admin/ai-feishu            → 配置状态 + 已连接知识库空间
 * POST /api/admin/ai-feishu { query }  → 测试检索知识库，返回命中的文档列表
 */

import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import {
  FeishuApiError,
  isFeishuConfigured,
  listFeishuSpaces,
  searchFeishuDocsRaw,
} from "@/lib/feishu";
import { sanitizeText } from "@/lib/sanitize";

export async function GET(req: NextRequest) {
  try {
    requireAdmin(req);

    const configured = isFeishuConfigured();
    const appId = process.env.FEISHU_APP_ID || "";
    // 脱敏展示，避免完整 APP ID 泄漏到前端
    const masked = appId.length >= 6 ? `${appId.slice(0, 4)}***${appId.slice(-2)}` : "***";

    let spaces: Array<{ space_id: string; name: string }> = [];
    let spaces_error: string | undefined;
    if (configured) {
      try {
        spaces = await listFeishuSpaces();
      } catch (error) {
        spaces_error = error instanceof FeishuApiError && error.code === 99991672
          ? "应用缺少飞书知识库读取权限（99991672）。请在飞书开放平台开通 wiki:wiki:readonly，发布应用版本，并确认应用可读取目标知识库。"
          : "暂时无法读取飞书知识库列表，请检查应用配置和网络后重试。";
      }
    }

    return ok({ configured, app_id: masked, spaces, spaces_error });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "获取飞书状态失败", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);

    if (!isFeishuConfigured()) {
      return err("未配置 FEISHU_APP_ID / FEISHU_APP_SECRET", 400);
    }

    const body = await req.json().catch(() => ({}));
    const query = sanitizeText(body.query, 100).trim();
    if (!query) return err("请输入检索关键词", 400);

    const topN = Math.min(Math.max(Number(body.top_n) || 5, 1), 10);
    const items = await searchFeishuDocsRaw(query, topN);

    return ok({ items, total: items.length });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "检索飞书知识库失败", 500);
  }
}
