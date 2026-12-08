import { Resolver } from "node:dns/promises";
import { BlockList, isIPv4 } from "node:net";
import { queryJavaStatus, type McStatus } from "./mc-status";

const blocked = new BlockList();
const nonPublic: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["168.63.129.16", 32], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
for (const [address, prefix] of nonPublic) blocked.addSubnet(address, prefix, "ipv4");

export interface ManagedStatus extends McStatus {
  checkedAt: string;
  result: "online" | "unreachable" | "unsupported" | "dns_error";
}

function publicIPv4(ip: string) {
  return isIPv4(ip) && !blocked.check(ip, "ipv4");
}

function parseAddress(address: string) {
  const match = address.trim().match(/^([a-z\d.-]+)(?::(\d{1,5}))?$/i);
  if (!match) return null;
  const host = match[1].replace(/\.$/, "");
  const port = match[2] ? Number(match[2]) : null;
  if ((!isIPv4(host) && !validHostname(host)) || (port !== null && (port < 1 || port > 65535))) return null;
  return { host, port };
}

function validHostname(host: string) {
  return host.length <= 253 && host.includes(".") &&
    host.split(".").every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label)) &&
    /[a-z]/i.test(host.split(".").at(-1) ?? "");
}

async function check(address: string): Promise<ManagedStatus> {
  const finish = (result: ManagedStatus["result"], data?: McStatus): ManagedStatus =>
    ({ online: result === "online", checkedAt: new Date().toISOString(), result, ...data });
  const parsed = parseAddress(address);
  if (!parsed) return finish("unsupported");
  const resolver = new Resolver({ timeout: 900, tries: 1 });
  let target = parsed.host;
  let port = parsed.port ?? 25565;

  if (!parsed.port && !isIPv4(target)) {
    const records = await resolver.resolveSrv("_minecraft._tcp." + target).catch(() => []);
    const record = records.sort((a, b) => a.priority - b.priority)[0];
    if (record) {
      target = record.name.replace(/\.$/, "");
      port = record.port;
      if (!validHostname(target) || port < 1 || port > 65535) return finish("unsupported");
    }
  }

  let ips: string[];
  try {
    ips = isIPv4(target) ? [target] : await resolver.resolve4(target);
  } catch {
    return finish("dns_error");
  }
  const ip = ips.find(publicIPv4);
  if (!ip) return finish("unsupported");
  // 将连接固定到已检查的公网 IP。握手继续使用域名，兼容虚拟主机。
  const data = await queryJavaStatus(parsed.host, port, ip);
  return finish(data.online ? "online" : "unreachable", data);
}

const ready = new Map<string, { expires: number; value: ManagedStatus }>();
const active = new Map<string, Promise<ManagedStatus>>();

export function checkManagedServer(id: number, address: string): Promise<ManagedStatus> | null {
  const key = id + ":" + address;
  const running = active.get(key);
  if (running) return running;
  const cached = ready.get(key);
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.value);
  if (active.size >= 4) return null;
  const task = check(address).then(value => {
    if (ready.size >= 128) {
      const oldest = ready.keys().next().value;
      if (oldest !== undefined) ready.delete(oldest);
    }
    ready.set(key, { expires: Date.now() + 15000, value });
    return value;
  }).finally(() => active.delete(key));
  active.set(key, task);
  return task;
}
