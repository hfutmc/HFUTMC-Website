import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { initMultipartUpload, CHUNK_SIZE } from "@/lib/r2";

// POST /api/admin/upload-multipart/init — 初始化分片上传，返回 uploadId + 每片的预签名 URL
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);

    const { filename, contentType, fileSize } = await req.json();
    if (!filename || !contentType || !fileSize) {
      return err("缺少 filename / contentType / fileSize");
    }

    const ext = filename.includes(".") ? filename.split(".").pop() : "";
    const key = `uploads/file_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext ? "." + ext : ""}`;
    const totalParts = Math.ceil(fileSize / CHUNK_SIZE);

    const result = await initMultipartUpload(key, contentType, filename, totalParts);

    return ok({
      uploadId: result.uploadId,
      key: result.key,
      parts: result.parts,
      contentDisposition: result.contentDisposition,
      publicUrl: result.publicUrl,
      totalParts,
      chunkSize: CHUNK_SIZE,
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "初始化分片上传失败", 500);
  }
}
