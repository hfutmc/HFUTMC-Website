import { NextRequest } from "next/server";
import { verifyToken, JwtPayload } from "./auth-utils";
import { getDb, saveDbSync, execute } from "./db";

/** 从请求中解析 JWT 用户信息，未登录返回 null */
export function getAuthUser(req: NextRequest): JwtPayload | null {
  const auth = req.headers.get("authorization");
  if (!auth || !auth.startsWith("Bearer ")) return null;
  return verifyToken(auth.slice(7));
}

/** 要求管理员及以上角色，否则抛出错误响应 */
export function requireAdmin(req: NextRequest): JwtPayload {
  const user = getAuthUser(req);
  if (!user) throw new AuthError("请先登录", 401);
  const adminRoles = ["admin", "super_admin", "web_dev"];
  if (!adminRoles.includes(user.role)) throw new AuthError("权限不足", 403);
  return user;
}

/** 要求超级管理员角色 */
export function requireSuperAdmin(req: NextRequest): JwtPayload {
  const user = getAuthUser(req);
  if (!user) throw new AuthError("请先登录", 401);
  if (user.role !== "super_admin") throw new AuthError("权限不足", 403);
  return user;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** 记录管理员操作日志（异步，不阻塞响应） */
export async function recordAdminLog(
  user: JwtPayload | null,
  method: string,
  path: string,
  params: string,
  statusCode: number,
  durationMs: number,
  ip: string
) {
  try {
    const d = await getDb();
    const sanitized = sanitizeParams(params);
    execute(d,
      `INSERT INTO admin_logs (user_id, username, method, path, params, status_code, duration_ms, ip) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [user?.user_id || 0, user?.littleskin_id || "", method, path, sanitized, statusCode, durationMs, ip]
    );
    // 异步保存
    setImmediate(() => saveDbSync());
  } catch {
    // 日志记录失败不影响业务
  }
}

function sanitizeParams(raw: string): string {
  if (!raw) return "";
  const sensitiveFields = ["password", "token", "authorization", "secret"];
  try {
    const parsed = JSON.parse(raw);
    for (const key of Object.keys(parsed)) {
      if (sensitiveFields.includes(key.toLowerCase())) {
        parsed[key] = "***";
      }
    }
    return JSON.stringify(parsed);
  } catch {
    return raw.length > 2000 ? raw.slice(0, 2000) + "...(truncated)" : raw;
  }
}
