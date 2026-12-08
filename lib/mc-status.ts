import net from "net";
import dns from "dns/promises";

// ===== Minecraft Server List Ping (SLP) 状态查询 =====
// 供 /api/server/status 接口与冰糖 AI 工具调用共用。
// 不依赖服务器安装任何插件：SLP 是原版协议自带的"服务器列表"协议，
// 向服务器发送握手 + 状态请求，即可拿到在线人数/版本等 JSON 信息。

const HOST = process.env.MC_STATUS_HOST || "hb.456258hf.com";
const DEFAULT_PORT = Number(process.env.MC_STATUS_PORT || 25565);
const CACHE_TTL = 30_000; // 30 秒内存缓存，避免频繁真实建连（玩家多时服务器会拒绝高频 ping）
const CONNECT_TIMEOUT = 4000; // 连接/响应超时

export interface McStatus {
  online: boolean;
  players?: number;
  max?: number;
  version?: string;
  motd?: string;
}

// 内存缓存：同一 30 秒内的所有查询共用一次真实握手结果
let cache: { at: number; data: McStatus } | null = null;

// ---- varint 编解码（Minecraft 协议基础类型） ----
function writeVarInt(value: number): Buffer {
  const bytes: number[] = [];
  let v = value;
  while (true) {
    if ((v & ~0x7f) === 0) {
      bytes.push(v & 0xff);
      break;
    }
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7; // 无符号右移，负协议版本（-1）也能正确编码
  }
  return Buffer.from(bytes);
}

function writeString(s: string): Buffer {
  const b = Buffer.from(s, "utf8");
  return Buffer.concat([writeVarInt(b.length), b]);
}

function readVarInt(buf: Buffer, offset: number): { value: number; offset: number } {
  let value = 0;
  let shift = 0;
  for (;;) {
    if (offset >= buf.length) throw new Error("数据不足");
    const b = buf[offset++];
    value |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
    if (shift > 35) throw new Error("varint 过长");
  }
  return { value: value >>> 0, offset };
}

// 解析 SLP 状态响应：packetLength varint + packetId(0x00) + jsonLength varint + json
function parseStatusResponse(buf: Buffer): McStatus | null {
  try {
    const packet = readVarInt(buf, 0);
    if (packet.offset + packet.value > buf.length) return null;
    const id = readVarInt(buf, packet.offset);
    if (id.value !== 0x00) return null; // 非 status 响应
    const len = readVarInt(buf, id.offset);
    if (len.offset + len.value !== packet.offset + packet.value) return null;
    const json = buf.subarray(len.offset, len.offset + len.value).toString("utf8");
    const data = JSON.parse(json);
    const version = data?.version?.name;
    if (typeof version !== "string") return null;
    return {
      online: true,
      players: Number.isSafeInteger(data?.players?.online) && data.players.online >= 0 ? data.players.online : undefined,
      max: Number.isSafeInteger(data?.players?.max) && data.players.max >= 0 ? data.players.max : undefined,
      version: version.slice(0, 160),
      motd: typeof data?.description === "string" ? data.description : typeof data?.description?.text === "string" ? data.description.text : "",
    };
  } catch {
    return null;
  }
}

/** 对服务器执行一次真实 SLP 状态查询 */
export function queryJavaStatus(host: string, port: number, connectionHost = host): Promise<McStatus> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: connectionHost, port });
    let settled = false;
    let received = Buffer.alloc(0);

    const finish = (data: McStatus) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      socket.destroy();
      resolve(data);
    };

    const deadline = setTimeout(() => finish({ online: false }), CONNECT_TIMEOUT);
    socket.on("error", () => finish({ online: false }));

    socket.on("connect", () => {
      // 1) 握手：protocol=-1，next state=1（status）
      const handshake = Buffer.concat([
        writeVarInt(0), // packet id: handshake
        writeVarInt(-1),
        writeString(host),
        Buffer.from([(port >> 8) & 0xff, port & 0xff]),
        writeVarInt(1),
      ]);
      // 2) 状态请求（空包）
      const statusReq = Buffer.from([0x01, 0x00]);
      socket.write(Buffer.concat([writeVarInt(handshake.length), handshake, statusReq]));
    });

    socket.on("data", (chunk: Buffer) => {
      received = Buffer.concat([received, chunk]);
      if (received.length > 64 * 1024) {
        finish({ online: false }); // 响应异常（过大），防止内存膨胀
        return;
      }
      const parsed = parseStatusResponse(received);
      if (parsed) finish(parsed);
    });

    socket.on("close", () => finish({ online: false }));
  });
}

/** 返回 30 秒内的缓存结果（无缓存/过期返回 null） */
export function getCachedMcStatus(): McStatus | null {
  if (cache && Date.now() - cache.at < CACHE_TTL) return cache.data;
  return null;
}

/** 查询服务器状态（命中 30 秒缓存则直接返回，否则真实握手并写入缓存） */
export async function queryMcStatus(): Promise<McStatus> {
  const hit = getCachedMcStatus();
  if (hit) return hit;

  // 通过 SRV 记录解析实际端口（_minecraft._tcp 域名），无记录则用默认 25565
  let port = DEFAULT_PORT;
  let connectionHost = HOST;
  try {
    const records = await dns.resolveSrv(`_minecraft._tcp.${HOST}`);
    const record = records.sort((a, b) => a.priority - b.priority)[0];
    if (record?.port && record.name) {
      port = record.port;
      connectionHost = record.name;
    }
  } catch { /* 无 SRV，用默认端口 */ }

  const response = await queryJavaStatus(HOST, port, connectionHost);
  const data = response.online ? { ...response, players: response.players ?? 0, max: response.max ?? 0 } : response;
  cache = { at: Date.now(), data };
  return data;
}
