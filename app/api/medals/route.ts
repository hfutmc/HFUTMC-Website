import { NextRequest } from "next/server";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { getDb, queryAll } from "@/lib/db";
import { MEDAL_SLUGS } from "@/lib/db";
import { ok, err, PUBLIC_CACHE } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

/** 勋章图文件名（每枚勋章 4 个档位） */
const MEDAL_RANKS = ["participation", "gold", "silver", "bronze"] as const;
const MEDAL_EXTS = ["png", "jpg"];

/** 勋章图实际存在的文件名（png 优先，jpg 回退） */
function rankFile(dir: string, rank: string): string | null {
  for (const ext of MEDAL_EXTS) {
    const f = path.join(dir, `${rank}.${ext}`);
    if (fs.existsSync(f)) return `${rank}.${ext}`;
  }
  return null;
}

/** 检查某勋章集（目录）下 4 个档位图是否齐全 */
function checkMedalSet(dir: string): Record<string, boolean> {
  const has: Record<string, boolean> = {};
  for (const rank of MEDAL_RANKS) has[rank] = !!rankFile(dir, rank);
  return has;
}

/** 投稿目录：public/medals/uploaded/{活动slug}/participation.png */
function uploadedDir(): string {
  return path.join(process.cwd(), "public", "medals", "uploaded");
}

/**
 * 活动名 → 勋章 slug：小写、非法字符转 "-"、保留中英文数字。
 * 用于「根据投稿的活动名命名勋章」与 URL/文件路径安全。
 */
function slugify(name: string): string {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return s || "medal";
}

// GET /api/medals — 勋章库（内置 / 投稿库 / 历史活动勋章），供活动管理选择勋章
export async function GET() {
  try {
    const db = await getDb();

    // 1. 内置勋章（AIGC 生成，public/medals/{slug}/ 下 4 张档位图）
    const builtin = MEDAL_SLUGS.map((slug) => {
      const dir = path.join(process.cwd(), "public", "medals", slug);
      return {
        slug,
        name: slug,
        source: "builtin" as const,
        has: checkMedalSet(dir),
      };
    });

    // 2. 投稿库（用户投稿的勋章：public/medals/uploaded/{slug}/participation.png）
    const uploaded: { slug: string; name: string; source: "uploaded"; has: Record<string, boolean> }[] = [];
    const udir = uploadedDir();
    if (fs.existsSync(udir)) {
      for (const entry of fs.readdirSync(udir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const dir = path.join(udir, entry.name);
        if (!rankFile(dir, "participation")) continue;
        uploaded.push({
          slug: entry.name,
          name: entry.name, // 投稿时以活动名命名
          source: "uploaded",
          has: checkMedalSet(dir),
        });
      }
    }

    // 3. 历史活动用过的勋章（events.medal_slug 去重）
    const rows = queryAll(
      db,
      `SELECT DISTINCT medal_slug FROM events WHERE deleted_at IS NULL AND medal_slug != ''`
    );
    const history = [...new Set(rows.map((r) => String(r.medal_slug)))]
      .filter((slug) => !MEDAL_SLUGS.includes(slug))
      .map((slug) => ({
        slug,
        name: slug,
        source: "history" as const,
        has: checkMedalSet(path.join(process.cwd(), "public", "medals", slug)),
      }));

    return ok({ builtin, uploaded, history }, 200, { "Cache-Control": PUBLIC_CACHE });
  } catch (e: any) {
    return err(e.message || "获取勋章库失败", 500);
  }
}

// POST /api/medals/upload — 投稿勋章上传（需登录）
// FormData: title=活动名, file=勋章图片（必须 50x50，PNG/JPEG/WebP，≤2MB）
// 存储为 public/medals/uploaded/{slug}/participation.png（按活动名命名，覆盖即更新）
export async function POST(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const form = await req.formData().catch(() => null);
    if (!form) return err("无效的请求", 400);
    const title = String(form.get("title") || "").trim();
    const file = form.get("file");

    if (!title) return err("请填写活动名称（将作为勋章命名）", 400);
    if (title.length > 100) return err("活动名称过长", 400);
    if (!(file instanceof File)) return err("请选择勋章图片", 400);

    // 50x50 像素硬性要求
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length > 2 * 1024 * 1024) return err("勋章图片不能超过 2MB", 400);
    let meta;
    try {
      meta = await sharp(buffer).metadata();
    } catch {
      return err("无法解析图片，请上传 PNG/JPEG/WebP 格式", 400);
    }
    if (meta.width !== 50 || meta.height !== 50) {
      return err(`勋章图片必须为 50x50 像素（当前 ${meta.width}x${meta.height}）`, 400);
    }

    const slug = slugify(title);
    const dir = path.join(uploadedDir(), slug);
    fs.mkdirSync(dir, { recursive: true });

    // 统一转为 PNG 存储（与其他勋章一致）
    await sharp(buffer).png().toFile(path.join(dir, "participation.png"));

    return ok({
      slug,
      name: title,
      url: `/medals/uploaded/${encodeURIComponent(slug)}/participation.png`,
    });
  } catch (e: any) {
    return err(e.message || "上传勋章失败", 500);
  }
}
