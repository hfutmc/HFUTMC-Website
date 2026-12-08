import { mkdirSync } from "node:fs";
import { isIP } from "node:net";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type SiteRuleMode = "block" | "whitelist";
type SiteRule = { ip: string; mode: SiteRuleMode };
type Visitor = { ip: string; lastPath: string; lastSeen: number; requests: number; denied: number };

const retention = 7 * 24 * 60 * 60 * 1000;
let db: DatabaseSync | undefined;
let nextPrune = 0;

export function trustsCloudflare() {
  return process.env.TRUST_CLOUDFLARE_PROXY === "1";
}

export function normalizeIp(value: string) {
  const ip = value.trim();
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6 || ip.includes("%")) return null;
  return new URL("http://[" + ip + "]/").hostname.slice(1, -1);
}

export function getVisitorIp(headers: Headers) {
  if (!trustsCloudflare()) return null;
  return normalizeIp(headers.get("cf-connecting-ip") || "");
}

function openStore() {
  if (db) return db;
  const dir = join(process.cwd(), "data");
  mkdirSync(dir, { recursive: true });
  const store = new DatabaseSync(join(dir, "site-access.db"));
  try {
    store.exec(`
      PRAGMA busy_timeout = 1000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS site_ip_rules (
        ip TEXT PRIMARY KEY,
        mode TEXT NOT NULL CHECK (mode IN ('block', 'whitelist'))
      );
      CREATE TABLE IF NOT EXISTS site_visitors (
        ip TEXT PRIMARY KEY,
        last_path TEXT NOT NULL,
        last_seen INTEGER NOT NULL,
        requests INTEGER NOT NULL,
        denied INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS site_visitors_last_seen ON site_visitors(last_seen);
    `);
    db = store;
    return store;
  } catch (error) {
    store.close();
    throw error;
  }
}

export function isBlocked(ip: string) {
  const rule = openStore().prepare("SELECT mode FROM site_ip_rules WHERE ip = ?").get(ip);
  return rule?.mode === "block";
}

export function recordVisitor(ip: string, path: string, denied: boolean) {
  const store = openStore();
  const now = Date.now();
  store.prepare(`
    INSERT INTO site_visitors (ip, last_path, last_seen, requests, denied) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT (ip) DO UPDATE SET last_path = excluded.last_path, last_seen = excluded.last_seen,
      requests = CASE WHEN last_seen >= ? THEN requests + 1 ELSE 1 END,
      denied = CASE WHEN last_seen >= ? THEN denied + excluded.denied ELSE excluded.denied END
  `).run(ip, path.slice(0, 240), now, Number(denied), now - retention, now - retention);
  if (now >= nextPrune) {
    store.exec("BEGIN IMMEDIATE");
    try {
      store.prepare("DELETE FROM site_visitors WHERE last_seen < ?").run(now - retention);
      store.exec("DELETE FROM site_visitors WHERE ip IN (SELECT ip FROM site_visitors ORDER BY last_seen DESC LIMIT -1 OFFSET 10000)");
      store.exec("COMMIT");
      nextPrune = now + 60_000;
    } catch (error) {
      store.exec("ROLLBACK");
      throw error;
    }
  }
}

export function readSiteAccess() {
  const store = openStore();
  const visitors = store.prepare(`
    SELECT ip, last_path AS lastPath, last_seen AS lastSeen, requests, denied
    FROM site_visitors WHERE last_seen >= ? ORDER BY last_seen DESC LIMIT 100
  `).all(Date.now() - retention) as Visitor[];
  const rules = store.prepare("SELECT ip, mode FROM site_ip_rules ORDER BY ip").all() as SiteRule[];
  return { trustsCloudflare: trustsCloudflare(), visitors, rules };
}

export function saveSiteRule(ip: string, mode: SiteRuleMode) {
  openStore().prepare(`
    INSERT INTO site_ip_rules (ip, mode) VALUES (?, ?)
    ON CONFLICT (ip) DO UPDATE SET mode = excluded.mode
  `).run(ip, mode);
}

export function removeSiteRule(ip: string) {
  openStore().prepare("DELETE FROM site_ip_rules WHERE ip = ?").run(ip);
}
