import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { abortMultipartUpload } from "@/lib/r2";

// POST /api/admin/upload-multipart/abort — 取消分片上传
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);

    const { key, uploadId } = await req.json();
    if (!key || !uploadId) {
      return err("缺少 key / uploadId");
    }

    await abortMultipartUpload(key, uploadId);

    return ok({ message: "已取消" });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "取消分片上传失败", 500);
  }
}
