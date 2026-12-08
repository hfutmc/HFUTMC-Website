import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";

export const sheetHeaders = ["同步ID","活动名称","分类","状态","开始时间","结束时间","活动内容","主持人"];
const types = new Set(["weekly","festival","inter-school","offline","other"]);
const statuses = new Set(["planning","ongoing","ended","interrupted","canceled","deleted"]);
type Row = [string,string,string,string,string,string,string,string];
type EventLink = {event_id:number; checksum:string};
type RecordRow = {values:Row; eventId?:number; rowNumber?:number};
type Change = {direction:"pull"|"push"|"link"; key:string; local?:RecordRow; remote?:RecordRow};
type Db = Awaited<ReturnType<typeof getDb>>;

export function syncConfigured() {
  return !!(process.env.FEISHU_SYNC_APP_ID && process.env.FEISHU_SYNC_APP_SECRET &&
    process.env.FEISHU_SYNC_SPREADSHEET_TOKEN && process.env.FEISHU_SYNC_SHEET_ID);
}

async function feishu<T>(path: string, options?: RequestInit) {
  const response = await fetch("https://open.feishu.cn/open-apis" + path, {
    ...options, cache:"no-store", redirect:"error", signal:AbortSignal.timeout(8000),
  });
  const payload = await response.json();
  if (!response.ok || payload.code !== 0) throw Error(`飞书请求失败（HTTP ${response.status}，代码 ${payload.code ?? "未知"}）`);
  return payload as T;
}

async function workbook() {
  const token = await feishu<{tenant_access_token?:string}>("/auth/v3/tenant_access_token/internal", {
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({app_id:process.env.FEISHU_SYNC_APP_ID, app_secret:process.env.FEISHU_SYNC_APP_SECRET}),
  });
  const id = process.env.FEISHU_SYNC_SHEET_ID!;
  const spreadsheet = encodeURIComponent(process.env.FEISHU_SYNC_SPREADSHEET_TOKEN!);
  if (!token.tenant_access_token || !/^[a-z\d]+$/i.test(id)) throw Error("飞书活动工作表配置无效");
  const headers = {Authorization:`Bearer ${token.tenant_access_token}`, "Content-Type":"application/json"};
  const metadata = await feishu<{data:{sheets:{sheet_id:string;grid_properties?:{row_count:number}}[]}}>(
    `/sheets/v3/spreadsheets/${spreadsheet}/sheets/query`, {headers});
  const sheet = metadata.data.sheets.find(item => item.sheet_id === id);
  const rowCount = sheet?.grid_properties?.row_count;
  if (!rowCount || rowCount > 1000) throw Error("活动同步表必须是独立工作表，且行数应介于 1 至 1000");
  const base = `/sheets/v2/spreadsheets/${spreadsheet}/values`;
  return {
    async read() {
      const range = encodeURIComponent(`${id}!A1:H${rowCount}`);
      const response = await feishu<{data:{valueRange:{values?:unknown[][]}}}>(`${base}/${range}?valueRenderOption=FormattedValue`, {headers});
      const [header,...rows] = response.data.valueRange.values ?? [];
      if (JSON.stringify(header?.slice(0,8)) !== JSON.stringify(sheetHeaders)) throw Error("同步表 A1:H1 与要求的表头不一致");
      const result = new Map<string,RecordRow>();
      rows.forEach((row,index) => {
        if (!row.some(value => value != null && value !== "")) return;
        const values = sheetHeaders.map((_,i) => String(row[i] ?? "").trim()) as Row;
        const [key,title,type,status,start,end,content,host] = values;
        const validDate = (value:string) => !value || (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(value) && Number.isFinite(Date.parse(value)));
        if (!/^(?:web-\d+|sheet-[a-z0-9_-]+)$/i.test(key) || result.has(key) || !title ||
            !types.has(type) || !statuses.has(status) || !validDate(start) || !validDate(end) ||
            title.length>200 || content.length>20000 || host.length>100) throw Error(`同步表第 ${index+2} 行字段无效或 ID 重复`);
        result.set(key,{values,rowNumber:index+2});
      });
      return result;
    },
    async write(row:Row, rowNumber?:number) {
      const range = rowNumber ? `${id}!A${rowNumber}:H${rowNumber}` : `${id}!A:H`;
      await feishu(rowNumber ? base : base+"_append?insertDataOption=INSERT_ROWS", {
        method:rowNumber ? "PUT" : "POST", headers,
        body:JSON.stringify({valueRange:{range,values:[row]}}),
      });
    },
  };
}

function checksum(row:Row) {
  return createHash("sha256").update(JSON.stringify(row)).digest("hex");
}

function snapshots(db:Db) {
  const links = new Map((db.prepare("SELECT * FROM feishu_activity_links").all() as unknown as (EventLink & {sync_key:string})[]).map(link => [link.sync_key,link]));
  const linked = new Map([...links].map(([key,value]) => [value.event_id,key]));
  const local = new Map<string,RecordRow>();
  for (const e of db.prepare("SELECT id,title,type,status,start_time,end_time,content,host_name,deleted_at FROM events ORDER BY id").all()) {
    const eventId = Number(e.id);
    const link = linked.get(eventId);
    if (!link && e.deleted_at) continue;
    const key = link ?? `web-${eventId}`;
    const values = [key,e.title,e.type,e.deleted_at ? "deleted" : e.status,e.start_time,e.end_time,e.content,e.host_name]
      .map(value => String(value ?? "").trim()) as Row;
    local.set(key,{values,eventId});
  }
  return {local,links};
}

function plan(local:Map<string,RecordRow>,remote:Map<string,RecordRow>,links:Map<string,EventLink>) {
  const changes: Change[] = [];
  const conflicts:string[] = [];
  for (const key of new Set([...local.keys(),...remote.keys()])) {
    const left = local.get(key), right = remote.get(key), baseline = links.get(key)?.checksum;
    const site = left && checksum(left.values), sheet = right && checksum(right.values);
    if (site === sheet && left && right) {
      if (baseline !== site) changes.push({direction:"link",key,local:left,remote:right});
    } else if (!baseline && left && !right) {
      changes.push({direction:"push",key,local:left});
    } else if (!baseline && right && !left && key.startsWith("sheet-") && right.values[3] !== "deleted") {
      changes.push({direction:"pull",key,remote:right});
    } else if (baseline && left && right && baseline === site) {
      changes.push({direction:"pull",key,local:left,remote:right});
    } else if (baseline && left && right && baseline === sheet) {
      changes.push({direction:"push",key,local:left,remote:right});
    } else {
      conflicts.push(key);
    }
  }
  return {changes,conflicts};
}

function saveLink(db:Db,key:string,eventId:number,values:Row) {
  db.prepare("INSERT INTO feishu_activity_links (sync_key,event_id,checksum) VALUES (?,?,?) ON CONFLICT(sync_key) DO UPDATE SET checksum=excluded.checksum")
    .run(key,eventId,checksum(values));
}

export async function syncEvents(actorId:number, dryRun:boolean, previewToken?:string) {
  if (!syncConfigured()) throw Error("请先配置独立的飞书活动同步应用和工作表");
  const db = await getDb();
  db.exec("CREATE TABLE IF NOT EXISTS feishu_activity_links (sync_key TEXT PRIMARY KEY, event_id INTEGER NOT NULL UNIQUE REFERENCES events(id), checksum TEXT NOT NULL)");
  const remoteSheet = await workbook();
  const remote = await remoteSheet.read();
  const {local,links} = snapshots(db);
  const {changes,conflicts} = plan(local,remote,links);
  const planToken = createHash("sha256").update(JSON.stringify({changes,conflicts})).digest("hex");
  const result = { planToken, push:changes.filter(change=>change.direction==="push").length,
    pull:changes.filter(change=>change.direction==="pull").length, conflicts, applied:0, remaining:changes.length };
  if (dryRun) return result;
  if (conflicts.length || previewToken !== planToken) throw Error("预览已失效或存在冲突，请重新预览");
  for (const {direction,key,local:before,remote:target} of changes.slice(0,5)) {
    if (direction === "push") {
      const current = (await remoteSheet.read()).get(key);
      if (target ? !current || checksum(current.values)!==checksum(target.values) || current.rowNumber!==target.rowNumber : current) {
        throw Error(`飞书记录 ${key} 已变动，请重新预览`);
      }
      await remoteSheet.write(before!.values,current?.rowNumber);
      saveLink(db,key,before!.eventId!,before!.values);
    } else if (direction === "link") {
      saveLink(db,key,before!.eventId!,before!.values);
    } else {
      const values = target!.values;
      const [,title,kind,status,start,end,content,host] = values;
      db.exec("BEGIN IMMEDIATE");
      try {
        let eventId = before?.eventId;
        if (eventId) {
          const current = snapshots(db).local.get(key);
          if (!current || checksum(current.values) !== checksum(before!.values)) throw Error(`官网活动 ${key} 已变动，请重新预览`);
          db.prepare("UPDATE events SET title=?,type=?,status=CASE WHEN ?='deleted' THEN status ELSE ? END,start_time=?,end_time=?,content=?,host_name=?,deleted_at=CASE WHEN ?='deleted' THEN CURRENT_TIMESTAMP ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE id=?")
            .run(title,kind,status,status,start||null,end||null,content,host,status,eventId);
        } else {
          const inserted = db.prepare("INSERT INTO events (title,type,status,host_id,host_name,start_time,end_time,content) VALUES (?,?,?,?,?,?,?,?)")
            .run(title,kind,status,actorId,host,start||null,end||null,content);
          eventId = Number(inserted.lastInsertRowid);
        }
        saveLink(db,key,eventId,values);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
    result.applied++;
  }
  result.remaining -= result.applied;
  return result;
}
