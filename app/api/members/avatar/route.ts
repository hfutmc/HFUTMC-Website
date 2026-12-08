import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb, execute, queryAll, queryOne, saveDbSync } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";
import { detectImageType, reencodeAvatar } from "@/lib/image-utils";
import { uploadToR2, listR2Keys, deleteFromR2 } from "@/lib/r2";
import { completeOnboardingStep } from "@/lib/onboarding";

const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

// 写入头像使用记录，并清理超过 50 条的最旧记录（防止表无限膨胀）
function recordAvatarHistory(db: import("node:sqlite").DatabaseSync, userId: number, avatarUrl: string, source: "custom" | "littleskin") {
  execute(db, "DELETE FROM avatar_history WHERE user_id = ? AND avatar_url = ? AND source = ?", [userId, avatarUrl, source]);
  execute(db, "INSERT INTO avatar_history (user_id, avatar_url, source) VALUES (?, ?, ?)", [userId, avatarUrl, source]);
  const rows = queryAll(db, "SELECT id FROM avatar_history WHERE user_id = ? ORDER BY id DESC LIMIT -1 OFFSET 50", [userId]);
  for (const row of rows) execute(db, "DELETE FROM avatar_history WHERE id = ?", [row.id]);
}

function objectKeyFromUrl(value: unknown): string {
  const url = String(value || "").trim();
  if (!url) return "";
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ""));
  } catch {
    return url.startsWith("uploads/") ? url : "";
  }
}

/** 只清理已不在最近 50 条历史和当前资料中引用的旧头像对象。 */
async function cleanupObsoleteAvatarObjects(db: import("node:sqlite").DatabaseSync, userId: number) {
  const keepKeys = new Set<string>();
  const current = queryOne(db, "SELECT avatar_url FROM profiles WHERE user_id = ?", [userId]);
  const currentKey = objectKeyFromUrl(current?.avatar_url);
  if (currentKey) keepKeys.add(currentKey);
  for (const row of queryAll(db, "SELECT avatar_url FROM avatar_history WHERE user_id = ? AND avatar_url != ''", [userId])) {
    const key = objectKeyFromUrl(row.avatar_url);
    if (key) keepKeys.add(key);
  }

  const prefix = `uploads/avatar_${userId}`;
  const ownedKey = new RegExp(`^uploads/avatar_${userId}(?:_|\\.png$)`);
  const keys = await listR2Keys(prefix);
  for (const key of keys) {
    if (ownedKey.test(key) && !keepKeys.has(key)) await deleteFromR2(key);
  }
}

// POST /api/members/avatar — 上传头像到 Cloudflare R2（含魔数校验 + 重编码）
export async function POST(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const fd = await req.formData();
    const file = fd.get("avatar") as File;

    if (!file || typeof file === "string") return err("请上传头像文件");

    // 大小校验
    if (file.size > MAX_SIZE) {
      return err("头像文件不能超过 5 MB");
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // 魔数字节校验 — 验证文件真实类型，防止伪造 MIME
    const detectedType = detectImageType(buffer);
    if (!detectedType) {
      return err("文件不是有效的图片格式，仅支持 PNG / JPG / GIF / WebP");
    }

    // 安全重编码：剥离元数据、缩放、输出 PNG
    let processedBuffer: Buffer;
    try {
      processedBuffer = await reencodeAvatar(buffer);
    } catch (reencErr: any) {
      return err(reencErr.message || "图片处理失败", 400);
    }

    // 每次上传都使用不可变地址，避免浏览器缓存和历史记录全部指向同一张覆盖后的图片。
    const key = `uploads/avatar_${user.user_id}_${Date.now()}_${randomUUID().slice(0, 8)}.png`;

    // 上传到 R2
    const avatarUrl = await uploadToR2(key, processedBuffer, "image/png");

    // 更新数据库
    const db = await getDb();
    execute(db, "UPDATE profiles SET avatar_url = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?", [avatarUrl, user.user_id]);
    recordAvatarHistory(db, user.user_id, avatarUrl, "custom");
    completeOnboardingStep(db, user.user_id, "avatar");
    saveDbSync();
    try { await cleanupObsoleteAvatarObjects(db, user.user_id); } catch { /* 清理失败不影响本次头像切换 */ }

    return ok({ avatar_url: avatarUrl });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "头像上传失败", 500);
  }
}

// DELETE /api/members/avatar — 恢复默认头像
// 清除自定义头像（avatar_url 置空，前端回落为 LittleSkin 角色模型头像）。
// 历史记录仍在引用的 R2 文件继续保留，避免头像使用记录失效。
export async function DELETE(req: NextRequest) {
  try {
    const user = getAuthUser(req);
    if (!user) return err("请先登录", 401);

    const db = await getDb();
    execute(db, "UPDATE profiles SET avatar_url = '', updated_at = CURRENT_TIMESTAMP WHERE user_id = ?", [user.user_id]);
    recordAvatarHistory(db, user.user_id, "", "littleskin");
    saveDbSync();

    return ok({ avatar_url: "" });
  } catch (e: any) {
    if (e.status) return err(e.message, e.status);
    return err(e.message || "恢复默认头像失败", 500);
  }
}
