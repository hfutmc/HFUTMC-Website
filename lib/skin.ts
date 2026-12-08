// 玩家皮肤获取工具
// 优先 LittleSkin CSL API → 回退 minotar.net（Mojang 正版皮肤）
// 供皮肤下载接口 /api/skin/[name] 与 3D 预览组件使用

export interface SkinInfo {
  found: boolean;
  /** 皮肤模型：slim = Alex 细手臂，default = Steve 粗手臂 */
  model?: "slim" | "default";
  /** 皮肤 PNG 原始数据（未找到时为 undefined） */
  png?: Buffer;
  contentType?: string;
}

// ===== 服务端内存缓存 =====
// LittleSkin 接口响应慢（首次 3~8 秒），且有限流。
// 缓存皮肤数据避免每次打开成员页都实时请求，保证其他人也能秒开。
const CACHE_TTL = 10 * 60 * 1000; // 10 分钟
const MAX_CACHE = 300;
const skinCache = new Map<string, { info: SkinInfo; at: number }>();

/**
 * 获取玩家完整皮肤（带内存缓存）
 * @param name LittleSkin 角色名 / Minecraft 用户名（自动去掉 LS_ 前缀）
 */
export async function getPlayerSkin(name: string): Promise<SkinInfo> {
  const key = name.toLowerCase();
  const hit = skinCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.info;

  const info = await fetchFromSources(name);

  // 只缓存"找到"的结果，未找到的每次都重试（用户可能刚上传皮肤）
  if (info.found) {
    skinCache.set(key, { info, at: Date.now() });
    // 防止内存无限增长：超出上限时删除最旧的
    if (skinCache.size > MAX_CACHE) {
      skinCache.delete(skinCache.keys().next().value as string);
    }
  }
  return info;
}

/** 每个上游请求的超时时间（毫秒），避免卡死拖慢页面 */
const UPSTREAM_TIMEOUT = 8000;

async function fetchFromSources(name: string): Promise<SkinInfo> {
  const cleanName = name.startsWith("LS_") ? name.slice(3) : name;
  if (!cleanName) return { found: false };

  // 1. LittleSkin CSL API：返回角色的皮肤纹理 hash（slim/default 分别记录）
  try {
    const csl = await fetch(
      `https://littleskin.cn/csl/${encodeURIComponent(cleanName)}.json`,
      { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT) },
    );
    if (csl.ok) {
      const data = await csl.json();
      const slim: string | undefined = data?.skins?.slim;
      const def: string | undefined = data?.skins?.default;
      const hash = slim || def;
      if (hash) {
        const model: "slim" | "default" = slim ? "slim" : "default";
        // 2. 下载皮肤纹理
        const textureRes = await fetch(
          `https://littleskin.cn/textures/${hash}`,
          { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT) },
        );
        if (textureRes.ok) {
          const buf = Buffer.from(await textureRes.arrayBuffer());
          return { found: true, model, png: buf, contentType: "image/png" };
        }
      }
    }
  } catch { /* 继续尝试回退 */ }

  // 3. 回退 minotar（Mojang 正版皮肤，按用户名查询）
  try {
    const res = await fetch(
      `https://minotar.net/skin/${encodeURIComponent(cleanName)}`,
      { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT) },
    );
    if (res.ok) {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("image")) {
        const buf = Buffer.from(await res.arrayBuffer());
        return { found: true, model: "default", png: buf, contentType: ct };
      }
    }
  } catch { /* 最后返回未找到 */ }

  return { found: false };
}
