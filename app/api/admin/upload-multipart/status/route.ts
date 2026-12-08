import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { listUploadedParts } from "@/lib/r2";

// POST /api/admin/upload-multipart/status — 查询已上传分片（断点续传用）
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);

    const { key, uploadId } = await req.json();
    if (!key || !uploadId) {
      return err("缺少 key / uploadId");
    }

    const parts = await listUploadedParts(key, uploadId);

    return ok({
      parts: parts.map((p) => ({ partNumber: p.PartNumber, eTag: p.ETag, size: p.Size })),
      uploadedBytes: parts.reduce((sum, p) => sum + p.Size, 0),
      uploadedParts: parts.map((p) => p.PartNumber),
    });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "查询分片状态失败", 500);
  }
}
