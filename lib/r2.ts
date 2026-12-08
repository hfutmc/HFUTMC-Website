import {
  S3Client,
  ListObjectsV2Command,
  PutObjectCommand,
  DeleteObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  ListPartsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const s3 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT!,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
  forcePathStyle: true, // R2 必须用 path-style，否则 URL 格式错误
});

const BUCKET = process.env.R2_BUCKET!;
const PUBLIC_URL = process.env.R2_PUBLIC_URL!;

/**
 * 上传文件到 Cloudflare R2
 * @param key 存储路径（如 uploads/event_xxx.png）
 * @param buffer 文件内容
 * @param contentType MIME 类型
 * @returns 公开访问 URL
 */
export async function uploadToR2(key: string, buffer: Buffer, contentType: string): Promise<string> {
  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: buffer,
    ContentType: contentType,
  }));
  return `${PUBLIC_URL}/${key}`;
}

/**
 * 删除 R2 文件
 * @param key 存储路径
 */
export async function deleteFromR2(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({
    Bucket: BUCKET,
    Key: key,
  }));
}

/**
 * 生成预签名 PUT URL，用于浏览器直传大文件到 R2
 * @param key 存储路径
 * @param contentType 文件 MIME 类型
 * @param originalFilename 原始文件名（用于 Content-Disposition，下载时保留原名）
 * @param expiresIn 过期秒数（默认 900 = 15 分钟）
 * @returns { url, contentDisposition } — 预签名 PUT URL 和需匹配的头
 */
export async function generatePresignedPutUrl(
  key: string,
  contentType: string,
  originalFilename?: string,
  expiresIn = 900,
): Promise<{ url: string; contentDisposition: string | null }> {
  // URL 编码文件名，处理中文和特殊字符
  const encodedFilename = originalFilename
    ? encodeURIComponent(originalFilename)
    : undefined;
  const contentDisposition = encodedFilename
    ? `attachment; filename*=UTF-8''${encodedFilename}`
    : null;

  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    ...(contentDisposition ? { ContentDisposition: contentDisposition } : {}),
  });
  const url = await getSignedUrl(s3, command, { expiresIn });
  return { url, contentDisposition };
}

/**
 * 列出匹配前缀的 R2 文件 key
 * @param prefix 前缀（如 uploads/avatar_10）
 * @returns key 数组
 */
export async function listR2Keys(prefix: string): Promise<string[]> {
  const result = await s3.send(new ListObjectsV2Command({
    Bucket: BUCKET,
    Prefix: prefix,
  }));
  return (result.Contents || []).map((o) => o.Key!).filter(Boolean);
}

// ====== 分片上传（断点续传）======

const CHUNK_SIZE = 10 * 1024 * 1024; // 10MB 每片

/**
 * 初始化分片上传
 * @param key 存储路径
 * @param contentType 文件 MIME 类型
 * @param originalFilename 原始文件名
 * @param totalParts 分片总数
 * @param expiresIn 预签名 URL 过期秒数
 * @returns uploadId + 每片的预签名 PUT URL + contentDisposition
 */
export async function initMultipartUpload(
  key: string,
  contentType: string,
  originalFilename: string,
  totalParts: number,
  expiresIn = 3600,
): Promise<{
  uploadId: string;
  key: string;
  parts: { partNumber: number; url: string }[];
  contentDisposition: string | null;
  publicUrl: string;
}> {
  // 1. 创建分片上传
  const encodedFilename = encodeURIComponent(originalFilename);
  const contentDisposition = `attachment; filename*=UTF-8''${encodedFilename}`;

  const createCmd = new CreateMultipartUploadCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    ContentDisposition: contentDisposition,
  });
  const { UploadId } = await s3.send(createCmd);
  if (!UploadId) throw new Error("创建分片上传失败");

  // 2. 为每一片生成预签名 PUT URL
  const parts: { partNumber: number; url: string }[] = [];
  for (let i = 1; i <= totalParts; i++) {
    const partCmd = new UploadPartCommand({
      Bucket: BUCKET,
      Key: key,
      UploadId,
      PartNumber: i,
    });
    const url = await getSignedUrl(s3, partCmd, { expiresIn });
    parts.push({ partNumber: i, url });
  }

  const publicUrl = `${PUBLIC_URL}/${key}`;

  return { uploadId: UploadId, key, parts, contentDisposition, publicUrl };
}

/**
 * 完成分片上传（合并所有分片）
 * @param key 存储路径
 * @param uploadId 分片上传 ID
 * @param parts 已完成的分片 { PartNumber, ETag }
 */
export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  parts: { PartNumber: number; ETag: string }[],
): Promise<void> {
  // 按 PartNumber 排序（S3 要求）
  const sorted = [...parts].sort((a, b) => a.PartNumber - b.PartNumber);
  await s3.send(new CompleteMultipartUploadCommand({
    Bucket: BUCKET,
    Key: key,
    UploadId: uploadId,
    MultipartUpload: { Parts: sorted },
  }));
}

/**
 * 取消分片上传
 * @param key 存储路径
 * @param uploadId 分片上传 ID
 */
export async function abortMultipartUpload(key: string, uploadId: string): Promise<void> {
  await s3.send(new AbortMultipartUploadCommand({
    Bucket: BUCKET,
    Key: key,
    UploadId: uploadId,
  }));
}

/**
 * 查询已上传的分片（用于断点续传）
 * @param key 存储路径
 * @param uploadId 分片上传 ID
 * @returns 已上传的分片 number 列表
 */
export async function listUploadedParts(
  key: string,
  uploadId: string,
): Promise<{ PartNumber: number; ETag: string; Size: number }[]> {
  const result = await s3.send(new ListPartsCommand({
    Bucket: BUCKET,
    Key: key,
    UploadId: uploadId,
  }));
  return (result.Parts || []).map((p) => ({
    PartNumber: p.PartNumber!,
    ETag: p.ETag!,
    Size: p.Size!,
  }));
}

let usageRequest: ReturnType<typeof collectR2Usage> | undefined;
let usageCache: { expiresAt: number; value: Awaited<ReturnType<typeof collectR2Usage>> } | undefined;

async function collectR2Usage() {
  if (!BUCKET || !process.env.R2_ENDPOINT || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
    throw Error("未配置 R2 存储");
  }
  let bytes = 0;
  let objects = 0;
  let continuation: string | undefined;
  const signal = AbortSignal.timeout(7000);
  for (let page = 0; page < 20; page++) {
    try {
      const result = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, ContinuationToken: continuation }), {abortSignal: signal});
      for (const item of result.Contents ?? []) { bytes += item.Size ?? 0; objects++; }
      continuation = result.NextContinuationToken;
      if (!result.IsTruncated) return { bytes, objects, partial: false };
      if (!continuation) break;
    } catch {
      throw Error("R2 读取失败，请检查存储配置和列举对象权限");
    }
  }
  return { bytes, objects, partial: true };
}

export async function getR2Usage() {
  if (usageCache && usageCache.expiresAt > Date.now()) return usageCache.value;
  usageRequest ??= collectR2Usage()
    .then(value => { usageCache = {expiresAt: Date.now()+60_000, value}; return value; })
    .finally(() => { usageRequest = undefined; });
  return usageRequest;
}

export { CHUNK_SIZE };
