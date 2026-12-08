import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { uploadToR2 } from "@/lib/r2";

const MAX_SIZE = 50 * 1024 * 1024; // 50 MB

// POST /api/admin/upload — 管理员上传文件到 Cloudflare R2（图片 + 常见活动文件格式）
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);

    const fd = await req.formData();
    const file = fd.get("file") as File;
    if (!file || typeof file === "string") return err("请选择文件");

    if (file.size > MAX_SIZE) return err("文件不能超过 50 MB");

    // 校验 MIME 类型（图片 + 压缩包/文档等活动文件）
    const allowedTypes = new Set([
      "image/png", "image/jpeg", "image/gif", "image/webp",
      "application/zip", "application/x-zip-compressed", "application/x-7z-compressed",
      "application/pdf", "text/plain", "text/markdown",
      "application/octet-stream", "application/vnd.minecraft.mcpack", "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]);
    if (!allowedTypes.has(file.type)) {
      return err("不支持的文件类型：" + (file.type || "未知"));
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const extMap: Record<string, string> = {
      "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp",
      "application/zip": "zip", "application/x-zip-compressed": "zip",
      "application/x-7z-compressed": "7z", "application/pdf": "pdf",
      "text/plain": "txt", "text/markdown": "md",
      "application/vnd.minecraft.mcpack": "mcpack", "application/msword": "doc",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
      "application/octet-stream": "bin",
    };
    const ext = extMap[file.type] || "bin";
    const key = `uploads/event_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;

    const url = await uploadToR2(key, buffer, file.type || "application/octet-stream");

    return ok({ url, filename: key });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "上传失败", 500);
  }
}
