const zone = process.env.CF_ZONE_ID;
const token = process.env.CF_API_TOKEN;
export const edgeConfigured = !!(zone && /^[a-f0-9]{32}$/i.test(zone) && token);
const rulesPath = `/zones/${zone}/firewall/access_rules/rules`;
const marker = "HFUTMC admin";

export interface EdgeRule {
  id: string;
  mode: "block" | "whitelist";
  ip: string;
  managed: boolean;
}
export interface EdgeEvent {
  datetime: string;
  clientIP: string;
  action: string;
  source: string;
  clientRequestPath: string;
}
async function cloudflare<T>(path: string, init?: RequestInit) {
  if (!edgeConfigured) throw new Error("Cloudflare API 未配置");
  const response = await fetch("https://api.cloudflare.com/client/v4" + path, {
    ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(7000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const body = await response.json();
  if (!response.ok || body.success === false || body.errors?.length) {
    throw new Error(`Cloudflare 请求失败（HTTP ${response.status}），请检查令牌权限或套餐支持`);
  }
  return body as T;
}
type RawRule = {
  id: string; mode: string; notes?: string; configuration?: {target?: string; value?: string};
};
export async function readEdgeRules(): Promise<EdgeRule[]> {
  const {result} = await cloudflare<{result: RawRule[]}>(rulesPath + "?per_page=100");
  return result.flatMap(rule => {
    const { target, value } = rule.configuration ?? {};
    if (!value || !["ip", "ip6", "ip_range"].includes(target ?? "") ||
        (rule.mode !== "block" && rule.mode !== "whitelist")) return [];
    return [{ id: rule.id, mode: rule.mode, ip: value, managed: rule.notes === marker }];
  });
}
export async function addEdgeRule(ip: string, version: number, mode: EdgeRule["mode"]) {
  await cloudflare(rulesPath, {
    method: "POST",
    body: JSON.stringify({ mode, configuration: {target: version === 6 ? "ip6" : "ip", value: ip}, notes: marker }),
  });
}
export async function removeEdgeRule(id: string) {
  const path = `${rulesPath}/${id}`;
  const {result} = await cloudflare<{result:RawRule}>(path);
  if (result.notes !== marker) throw Error("只能在此删除由官网后台创建的规则");
  await cloudflare(path, { method: "DELETE" });
}
export async function readEdgeEvents(): Promise<EdgeEvent[]> {
  const query = `query($zone: string!, $from: Time!, $to: Time!) {
    viewer { zones(filter: {zoneTag: $zone}) {
      firewallEventsAdaptive(filter: {datetime_geq: $from, datetime_leq: $to}, limit: 30, orderBy: [datetime_DESC]) {
        datetime clientIP action source clientRequestPath
      }
    } }
  }`;
  const body = await cloudflare<{data?:{viewer?:{zones?:{firewallEventsAdaptive?:EdgeEvent[]}[]}}}>("/graphql", {
    method: "POST", body: JSON.stringify({query, variables:{zone, from:new Date(Date.now()-86_400_000).toISOString(), to:new Date().toISOString()}}),
  });
  const result = body.data?.viewer?.zones?.[0]?.firewallEventsAdaptive;
  if (!result) throw Error("Cloudflare 未返回安全事件数据");
  return result;
}
