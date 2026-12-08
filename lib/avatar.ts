// 头像工具：通过后端代理获取 LittleSkin 玩家头像
// 后端通过 Yggdrasil API 获取皮肤 → 提取脸部（含帽子层）→ 返回 PNG

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

// 默认 Steve 头像（后端不处理 Steve/Alex，直接用静态图）
const STEVE_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%238B6914'/%3E%3Crect x='8' y='8' width='8' height='8' fill='%23A0522D'/%3E%3Crect x='24' y='8' width='8' height='8' fill='%23A0522D'/%3E%3Crect x='16' y='16' width='8' height='6' fill='%23F5DEB3'/%3E%3Crect x='16' y='22' width='8' height='2' fill='%23000'/%3E%3Crect x='24' y='22' width='8' height='2' fill='%23F5DEB3'/%3E%3C/svg%3E";

/**
 * 获取玩家头像 URL（通过后端 LittleSkin Yggdrasil 代理）
 * @param playerName Minecraft 玩家角色名
 * @param size 像素大小，默认 64
 */
export function getAvatarUrl(playerName: string, size: number = 64): string {
  if (!playerName || playerName === "Steve" || playerName === "Alex") {
    return STEVE_AVATAR;
  }
  // 去掉可能的 LS_ 前缀
  const cleanName = playerName.startsWith("LS_")
    ? playerName.slice(3)
    : playerName;
  // layer=3：头部外层按 Minecraft 9/8 模型比例独立放大，并绕过旧平面头像缓存。
  return `${API_BASE}/avatar/${encodeURIComponent(cleanName)}?size=${size}&layer=3`;
}

/**
 * 获取 Minecraft 玩家头像（同 getAvatarUrl）
 */
export function getMcAvatarUrl(minecraftUsername: string, size: number = 64): string {
  return getAvatarUrl(minecraftUsername, size);
}
