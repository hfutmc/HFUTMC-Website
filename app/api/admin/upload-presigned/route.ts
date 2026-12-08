import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { generatePresignedPutUrl } from "@/lib/r2";

// POST /api/admin/upload-presigned — 生成预签名 PUT URL，浏览器直传大文件到 R2
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);

    const { filename, contentType } = await req.json();
    if (!filename || !contentType) return err("缺少 filename 或 contentType");

    const ext = filename.includes(".") ? filename.split(".").pop() : "";
    const key = `uploads/file_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext ? "." + ext : ""}`;

    const { url, contentDisposition } = await generatePresignedPutUrl(key, contentType, filename);

    const publicUrl = `${process.env.R2_PUBLIC_URL}/${key}`;

    return ok({ url, key, publicUrl, contentDisposition });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "生成上传链接失败", 500);
  }
}
