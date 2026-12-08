import { NextRequest } from "next/server";
import { ok, err } from "@/lib/response";
import { requireAdmin, AuthError } from "@/lib/api-auth";
import { completeMultipartUpload } from "@/lib/r2";

// POST /api/admin/upload-multipart/complete — 合并所有分片
export async function POST(req: NextRequest) {
  try {
    requireAdmin(req);

    const { key, uploadId, parts } = await req.json();
    if (!key || !uploadId || !parts?.length) {
      return err("缺少 key / uploadId / parts");
    }

    await completeMultipartUpload(key, uploadId, parts);

    return ok({ message: "上传完成", key });
  } catch (e: any) {
    if (e instanceof AuthError) return err(e.message, e.status);
    return err(e.message || "合并分片失败", 500);
  }
}
