"use client";

import { useEffect, useState, type FormEvent } from "react";
import { fetcher } from "@/lib/fetcher";
import { mcConfirm } from "@/lib/mc-modal-global";
import type { EdgeEvent, EdgeRule } from "@/lib/cloudflare-security";
import type { readSiteAccess } from "@/lib/site-access";

type Result<T> = {data?: T; error?: string};
type Health = {
  database: Result<boolean>; uptime: number;
  storage: Result<{bytes:number; objects:number; partial:boolean}>;
  events: Result<EdgeEvent[]>; rules: Result<EdgeRule[]>;
  access: Result<ReturnType<typeof readSiteAccess>>;
};
const endpoint = "/api/admin/site-health";

export function SiteHealthTab() {
  const [health,setHealth] = useState<Health>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [ip,setIp] = useState("");
  const [mode,setMode] = useState<EdgeRule["mode"]>("block");
  const [siteIp, setSiteIp] = useState("");
  const [siteMode, setSiteMode] = useState<EdgeRule["mode"]>("block");

  async function refresh() {
    setBusy(true);
    try { setHealth(await fetcher<Health>(endpoint, {cache:"no-store"})); }
    catch (error) { setMessage(error instanceof Error ? error.message : "读取失败"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);

  async function save(body: object, prompt: string) {
    if (busy || !(await mcConfirm(prompt))) return;
    setBusy(true);
    setMessage("");
    try {
      await fetcher(endpoint, {method:"POST", body:JSON.stringify(body)});
      setMessage("规则已更新");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "保存失败"); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void save({operation:"add", ip, mode}, mode === "block"
      ? `确认在 Cloudflare 封锁 ${ip}？`
      : `确认将 ${ip} 加入 Cloudflare 白名单？该地址的请求可能跳过部分安全检查。`);
  }
  return (
    <div className="grid gap-4">
      <header className="mc-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <h2 className="mc-title">网站健康</h2>
        <button className="mc-btn mc-btn-stone" type="button" disabled={busy} onClick={() => void refresh()}>刷新状态</button>
        {message && <p role="status" className="w-full text-sm">{message}</p>}
      </header>
      {health && <>
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <details open className="mc-panel site-disclosure px-4 py-2"><summary className="mc-title">站点进程与数据库</summary><p>{health.database.data ? "数据库运行正常" : "数据库连接异常"}</p><p className="pb-2">进程已运行 {Math.floor(health.uptime / 60)} 分钟</p></details>
          <details open className="mc-panel site-disclosure px-4 py-2"><summary className="mc-title">Cloudflare R2 对象占用</summary>
            {health.storage.data ? <p>{health.storage.data.partial ? "至少 " : ""}{(health.storage.data.bytes / (1024 ** 2)).toFixed(2)} MiB · {health.storage.data.objects.toLocaleString()} 个对象</p> : <p>{health.storage.error}</p>}
          </details>
        </div>
        <details open className="mc-panel site-disclosure min-w-0 p-4">
          <summary className="mc-title">访客 IP 记录</summary>
          {health.access.error && <p>{health.access.error}</p>}
          {health.access.data && <>
            {!health.access.data.trustsCloudflare && <p className="mb-2">可信 IP 来源未启用。通过 Cloudflare Tunnel 部署且源站仅对受信代理开放时，设置 TRUST_CLOUDFLARE_PROXY=1 后重启服务。</p>}
            <p className="mb-3 text-sm">显示最近活跃的 100 个 IP，保留最近 7 天内活跃的记录。仅统计到达本站的页面与接口请求。</p>
            {!health.access.data.visitors.length ? <p>暂无访客 IP 记录。</p> :
              <div className="overflow-x-auto">
                <table className="w-full min-w-[42rem] text-left text-sm">
                  <thead><tr><th scope="col">IP 地址</th><th scope="col">最近访问</th><th scope="col">最近路径</th><th scope="col">请求 / 拦截</th><th scope="col">操作</th></tr></thead>
                  <tbody>
                    {health.access.data.visitors.map(visitor => (
                      <tr key={visitor.ip} className="border-t border-mc-text/20">
                        <td className="break-all py-2 pr-3 font-mono">{visitor.ip}</td>
                        <td className="pr-3">{new Date(visitor.lastSeen).toLocaleString()}</td>
                        <td className="max-w-xs break-all pr-3">{visitor.lastPath}</td>
                        <td className="pr-3 tabular-nums">{visitor.requests} / {visitor.denied}</td>
                        <td>
                          {health.access.data?.rules.find(rule => rule.ip === visitor.ip)?.mode === "block" ? "已封禁" :
                            <button type="button" className="mc-btn mc-btn-stone" disabled={busy || !health.access.data?.trustsCloudflare}
                              onClick={() => void save({ scope: "site", operation: "add", ip: visitor.ip, mode: "block" }, `确认封禁 ${visitor.ip}？`)}>封禁</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
          </>}
        </details>
        <details open className="mc-panel site-disclosure p-4">
          <summary className="mc-title">本站 IP 黑白名单</summary>
          {health.access.error ? <p>{health.access.error}</p> : health.access.data && <>
            <p className="text-sm">黑名单拒绝访问本站，白名单恢复本站访问。每个地址保留一条规则。</p>
            <form className="my-3 flex flex-wrap items-end gap-2" onSubmit={event => {
              event.preventDefault();
              void save({ scope: "site", operation: "add", ip: siteIp, mode: siteMode },
                `确认将 ${siteIp} 加入本站${siteMode === "block" ? "黑名单" : "白名单"}？`);
            }}>
              <label className="grid gap-1">IP 地址<input className="mc-input" required maxLength={45} value={siteIp} onChange={event => setSiteIp(event.target.value)} placeholder="IPv4 或 IPv6" /></label>
              <label className="grid gap-1">处理方式<select className="mc-input" value={siteMode} onChange={event => setSiteMode(event.target.value as EdgeRule["mode"])}><option value="block">黑名单</option><option value="whitelist">白名单</option></select></label>
              <button className="mc-btn" disabled={busy || !health.access.data.trustsCloudflare}>保存规则</button>
            </form>
            {!health.access.data.rules.length ? <p>暂无本站 IP 规则。</p> :
              <ul className="grid gap-2">
                {health.access.data.rules.map(rule => (
                  <li key={rule.ip} className="flex flex-wrap items-center justify-between gap-2 border-t border-mc-text/20 py-2">
                    <span className="break-all">{rule.ip} · {rule.mode === "block" ? "黑名单" : "白名单"}</span>
                    <button type="button" disabled={busy} className="mc-btn mc-btn-stone"
                      onClick={() => void save({ scope: "site", operation: "delete", ip: rule.ip }, `确认移除 ${rule.ip} 的本站规则？`)}>移除</button>
                  </li>
                ))}
              </ul>}
          </>}
        </details>
        <details className="mc-panel site-disclosure min-w-0 p-4">
          <summary className="mc-title">Cloudflare 安全事件</summary>
          <p className="mb-3 text-sm">过去 24 小时记录，最多显示 30 条，数据可能经过采样。</p>
          {health.events.error ? <p>{health.events.error}</p> : !health.events.data?.length ? <p>暂无安全事件。</p> :
            <div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-sm"><thead><tr><th>时间</th><th>IP</th><th>处理</th><th>来源</th><th>路径</th></tr></thead>
              <tbody>{health.events.data.map((e,index) => <tr key={index} className="border-t border-mc-text/20"><td>{new Date(e.datetime).toLocaleString()}</td><td>{e.clientIP}</td><td>{e.action}</td><td>{e.source}</td><td className="max-w-xs break-all">{e.clientRequestPath}</td></tr>)}</tbody></table></div>}
        </details>
        <details className="mc-panel site-disclosure p-4">
          <summary className="mc-title">Cloudflare 边缘 IP 规则</summary>
          {health.rules.error ? <p>{health.rules.error}</p> : <>
            <form className="my-3 flex flex-wrap items-end gap-2" onSubmit={submit}>
              <label className="grid gap-1">IP 地址<input className="mc-input" required maxLength={45} value={ip} onChange={event=>setIp(event.target.value)} /></label>
              <label className="grid gap-1">处理方式<select className="mc-input" value={mode} onChange={event=>setMode(event.target.value as EdgeRule["mode"])}><option value="block">黑名单</option><option value="whitelist">白名单</option></select></label>
              <button className="mc-btn" disabled={busy}>添加规则</button>
            </form>
            <ul className="grid gap-2">{health.rules.data?.map(rule => <li key={rule.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-mc-text/20 py-2"><span className="break-all">{rule.ip} · {rule.mode==="block" ? "黑名单" : "白名单"}</span>{rule.managed && <button type="button" disabled={busy} className="mc-btn mc-btn-stone" onClick={()=>void save({operation:"delete",id:rule.id},`确认移除 ${rule.ip} 的 Cloudflare 规则？`)}>移除</button>}</li>)}</ul>
          </>}
        </details>
      </>}
    </div>
  );
}
