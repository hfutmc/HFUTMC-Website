/**
 * 飞书云文档 API 客户端
 * 用于获取社区飞书知识库中的文档内容，作为冰糖助手的知识来源
 *
 * 使用前需在 .env.local 中配置：
 *   FEISHU_APP_ID=cli_xxxxxxxxxxxx
 *   FEISHU_APP_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxx
 *
 * 飞书开放平台: https://open.feishu.cn/
 */

const FEISHU_HOST = "https://open.feishu.cn/open-apis";

// 单次飞书请求超时：避免上游慢导致整轮 AI 对话被拖住
const FEISHU_TIMEOUT = 5000;

let cachedToken: { token: string; expiresAt: number } | null = null;

/** 获取 tenant_access_token，自动缓存 */
async function getTenantToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.token;
  }

  const appId = process.env.FEISHU_APP_ID;
  const appSecret = process.env.FEISHU_APP_SECRET;
  if (!appId || !appSecret) {
    throw new Error("未配置 FEISHU_APP_ID / FEISHU_APP_SECRET 环境变量");
  }

  const res = await fetch(`${FEISHU_HOST}/auth/v3/tenant_access_token/internal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
    signal: AbortSignal.timeout(FEISHU_TIMEOUT),
  });

  if (!res.ok) {
    throw new Error(`飞书鉴权失败: ${res.status}`);
  }

  const data = await res.json() as any;
  if (data.code !== 0) {
    throw new Error(`飞书鉴权错误: ${data.msg || data.code}`);
  }

  cachedToken = {
    token: data.tenant_access_token as string,
    expiresAt: Date.now() + (data.expire as number) * 1000,
  };
  return cachedToken.token;
}

export class FeishuApiError extends Error {
  constructor(public readonly code: number | undefined, public readonly status: number) {
    super(`Feishu API error (${code ?? status})`);
    this.name = "FeishuApiError";
  }
}

/** 通用飞书 GET 请求 */
async function feishuGet<T = any>(path: string, params?: Record<string, string>): Promise<T> {
  const token = await getTenantToken();
  const url = new URL(`${FEISHU_HOST}${path}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  }

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(FEISHU_TIMEOUT),
  });

  const data = await res.json().catch(() => null) as { code?: number; data?: T } | null;
  if (!res.ok || data?.code !== 0) {
    throw new FeishuApiError(data?.code, res.status);
  }
  return data.data as T;
}

/** 通用飞书 POST 请求（部分接口如知识库搜索为 POST） */
async function feishuPost<T = any>(path: string, body?: unknown): Promise<T> {
  const token = await getTenantToken();
  const res = await fetch(`${FEISHU_HOST}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(FEISHU_TIMEOUT),
  });

  if (!res.ok) {
    throw new Error(`飞书 API ${path} 返回 ${res.status}`);
  }

  const data = await res.json() as any;
  if (data.code !== 0) {
    throw new Error(`飞书 API 错误: ${data.msg || data.code}`);
  }
  return data.data as T;
}

// ---------- 知识库查询接口 ----------

/** 飞书知识库搜索结果项 */
export interface FeishuSearchItem {
  title: string;
  content: string;
  document_id: string;
  url: string;
  update_time: string;
}

/** 知识库节点（用于本地遍历检索） */
interface KbNode {
  node_token?: string;
  obj_token?: string;
  title?: string;
  url?: string;
  obj_type?: number; // 1=Doc 8=Docx
  has_child?: boolean;
  node_update_time?: string;
}

/** 本地知识库快照（标题+正文），带 10 分钟缓存 */
interface KbDoc {
  title: string;
  content: string;
  document_id: string;
  url: string;
  update_time: string;
}
let kbCache: { ts: number; docs: KbDoc[] } | null = null;
const KB_CACHE_TTL = 10 * 60 * 1000;

/**
 * 在飞书知识库中搜索相关内容（不吞异常，供管理员测试/调教界面使用）
 *
 * 优先调用飞书官方搜索接口（/wiki/v2/nodes/search，需开通搜索权限且部分场景要求
 * user_access_token）；若接口不可用（如未授权、返回 404），自动回退为「遍历应用可见的
 * 知识库空间节点 + 本地关键词匹配」，保证在只开通「查看知识库」权限时也能检索。
 *
 * @param query 搜索关键词
 * @param topN 返回条数（1-20）
 */
export async function searchFeishuDocsRaw(query: string, topN = 5): Promise<FeishuSearchItem[]> {
  // 1. 优先走飞书官方搜索接口
  try {
    const result = await feishuPost<{
      items?: Array<{
        obj_token?: string;
        node_id?: string;
        title?: string;
        url?: string;
        obj_type?: number;
        update_time?: string;
      }>;
    }>("/wiki/v2/nodes/search", {
      query,
      page_size: Math.min(Math.max(topN, 1), 20),
    });

    const out: FeishuSearchItem[] = [];
    for (const item of result.items || []) {
      const title = item.title || "无标题";
      const documentId = item.obj_token || "";
      let content = "";
      // 仅文档类（Doc/Docx）可读正文
      if (documentId && (item.obj_type === 1 || item.obj_type === 8)) {
        content = await getFeishuDocContent(documentId);
      }
      out.push({
        title,
        content: (content || "").replace(/\n{3,}/g, "\n\n").trim().substring(0, 2000),
        document_id: documentId,
        url: item.url || "",
        update_time: item.update_time || "",
      });
    }
    return out;
  } catch (e: any) {
    // 2. 搜索接口不可用时回退本地检索
    console.warn("[飞书] 官方搜索接口不可用，回退本地知识库检索:", e.message);
  }

  const docs = await crawlFeishuSpaces();
  return matchDocsLocal(docs, query, topN);
}

/** 遍历应用可见的知识库空间节点，抓取标题 + 正文（含缓存） */
async function crawlFeishuSpaces(): Promise<KbDoc[]> {
  if (kbCache && Date.now() - kbCache.ts < KB_CACHE_TTL) return kbCache.docs;

  const docs: KbDoc[] = [];
  const MAX_DOCS = 60; // 限制抓取数量，避免首次检索过慢
  try {
    const spaces = await listFeishuSpaces();
    for (const space of spaces) {
      // 顶层节点（最多 2 页）
      let pageToken = "";
      for (let page = 0; page < 2 && docs.length < MAX_DOCS; page++) {
        const result = await feishuGet<{ items?: KbNode[]; has_more?: boolean; page_token?: string }>(
          `/wiki/v2/spaces/${space.space_id}/nodes`,
          { page_size: "50", ...(pageToken ? { page_token: pageToken } : {}) },
        );
        for (const item of result.items || []) {
          await collectKbNode(space.space_id, item, docs, MAX_DOCS);
          if (docs.length >= MAX_DOCS) break;
        }
        if (!result.has_more || !result.page_token) break;
        pageToken = result.page_token;
      }
      if (docs.length >= MAX_DOCS) break;
    }
  } catch (e: any) {
    console.warn("[飞书] 知识库遍历失败:", e.message);
  }

  kbCache = { ts: Date.now(), docs };
  return docs;
}

/** 收集单个节点（文档类抓正文，含子节点的再抓一层） */
async function collectKbNode(spaceId: string, item: KbNode, docs: KbDoc[], maxDocs: number) {
  const title = item.title || "无标题";
  let content = "";
  if (item.obj_token && (item.obj_type === 1 || item.obj_type === 8)) {
    content = await getFeishuDocContent(item.obj_token);
  }
  docs.push({
    title,
    content: content || "",
    document_id: item.obj_token || "",
    url: item.url || "",
    update_time: item.node_update_time || "",
  });

  // 有子节点则抓一层（文件夹/目录）
  if (item.has_child && item.node_token && docs.length < maxDocs) {
    try {
      const children = await feishuGet<{ items?: KbNode[] }>(
        `/wiki/v2/spaces/${spaceId}/nodes/${item.node_token}/children`,
        { page_size: "50" },
      );
      for (const c of children.items || []) {
        await collectKbNode(spaceId, c, docs, maxDocs);
        if (docs.length >= maxDocs) break;
      }
    } catch {
      // 子节点读取失败不影响其他文档
    }
  }
}

/** 在本地知识库快照中按关键词匹配（标题命中优先） */
function matchDocsLocal(docs: KbDoc[], query: string, topN: number): FeishuSearchItem[] {
  const q = query.toLowerCase();
  const scored = docs
    .map((d) => {
      const titleHit = d.title.toLowerCase().includes(q);
      const contentHit = d.content.toLowerCase().includes(q);
      if (!titleHit && !contentHit) return null;
      return { d, score: (titleHit ? 2 : 0) + (contentHit ? 1 : 0) };
    })
    .filter((x): x is { d: KbDoc; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topN).map(({ d }) => ({
    title: d.title,
    content: (d.content || "").replace(/\n{3,}/g, "\n\n").trim().substring(0, 2000),
    document_id: d.document_id,
    url: d.url,
    update_time: d.update_time,
  }));
}

/**
 * 在飞书知识库中搜索相关内容（失败静默降级，供 AI 对话使用，不阻断回答）
 */
export async function searchFeishuDocs(query: string, topN = 5): Promise<FeishuSearchItem[]> {
  try {
    return await searchFeishuDocsRaw(query, topN);
  } catch (e: any) {
    console.warn("[冰糖] 飞书知识库检索降级:", e.message);
    return [];
  }
}

/**
 * 获取指定文档的原始内容
 */
export async function getFeishuDocContent(documentId: string): Promise<string> {
  try {
    const result = await feishuGet<{ content?: string }>(
      `/docx/v1/documents/${documentId}/raw_content`,
    );
    return result.content || "";
  } catch {
    return "";
  }
}

/**
 * 列出应用可见的飞书知识库空间（用于展示对接状态）
 */
export async function listFeishuSpaces(): Promise<Array<{ space_id: string; name: string }>> {
  const result = await feishuGet<{
    items?: Array<{ space_id?: string; name?: string }>;
  }>("/wiki/v2/spaces", { page_size: "50" });
  return (result.items || [])
    .filter((s) => s.space_id)
    .map((s) => ({ space_id: s.space_id as string, name: s.name || "未命名知识库" }));
}

/** 检查飞书配置是否就绪 */
export function isFeishuConfigured(): boolean {
  return !!(process.env.FEISHU_APP_ID && process.env.FEISHU_APP_SECRET);
}
