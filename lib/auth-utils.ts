import crypto from "crypto";

const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-production";
const JWT_EXPIRE_HOURS = parseInt(process.env.JWT_EXPIRE_HOURS || "72");

// ===== JWT =====

export interface JwtPayload {
  user_id: number;
  littleskin_id: string;
  role: string;
}

function base64urlEncode(str: string): string {
  return Buffer.from(str).toString("base64url");
}

function base64urlDecode(str: string): string {
  return Buffer.from(str, "base64url").toString();
}

/** 生成 JWT token */
export function signToken(payload: JwtPayload): string {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);

  const claims = {
    ...payload,
    iat: now,
    exp: now + JWT_EXPIRE_HOURS * 3600,
    iss: "hfut-minecraft",
  };

  const headerB64 = base64urlEncode(JSON.stringify(header));
  const payloadB64 = base64urlEncode(JSON.stringify(claims));
  const signature = crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");

  return `${headerB64}.${payloadB64}.${signature}`;
}

/** 验证 JWT token，返回载荷或 null */
export function verifyToken(token: string): JwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, sigB64] = parts;

    const expectedSig = crypto
      .createHmac("sha256", JWT_SECRET)
      .update(`${headerB64}.${payloadB64}`)
      .digest("base64url");

    if (sigB64 !== expectedSig) return null;

    const claims = JSON.parse(base64urlDecode(payloadB64));
    const now = Math.floor(Date.now() / 1000);

    if (claims.exp && claims.exp < now) return null;

    return {
      user_id: claims.user_id,
      littleskin_id: claims.littleskin_id,
      role: claims.role,
    };
  } catch {
    return null;
  }
}

// ===== 密码哈希 =====

/** 哈希密码 (使用 SHA-256 + 随机盐) */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(password, salt, 10000, 64, "sha256")
    .toString("hex");
  return `${salt}:${hash}`;
}

/** 验证密码 */
export function comparePassword(password: string, hash: string): boolean {
  const [salt, storedHash] = hash.split(":");
  if (!salt || !storedHash) return false;
  const computed = crypto
    .pbkdf2Sync(password, salt, 10000, 64, "sha256")
    .toString("hex");
  return computed === storedHash;
}

// ===== 角色常量 =====

export const Role = {
  User: "user",
  Admin: "admin",
  SuperAdmin: "super_admin",
  WebDev: "web_dev",
} as const;

export function isAdminRole(role: string): boolean {
  return role === Role.Admin || role === Role.SuperAdmin || role === Role.WebDev;
}

export function isSuperAdmin(role: string): boolean {
  return role === Role.SuperAdmin;
}
