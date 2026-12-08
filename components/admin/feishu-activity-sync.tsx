"use client";

import { useEffect,useState } from "react";
import { fetcher } from "@/lib/fetcher";
import { mcConfirm } from "@/lib/mc-modal-global";
const path = "/api/admin/feishu-activity-sync";

type Preview = { planToken:string; push:number; pull:number; conflicts:string[]; applied:number; remaining:number };

export function FeishuActivitySync() {
  const [config,setConfig] = useState<{configured:boolean;headers:string[]}>();
  const [preview,setPreview] = useState<Preview>();
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  useEffect(() => {
    fetcher<{configured:boolean;headers:string[]}>(path).then(setConfig).catch(() => setNotice("同步配置读取失败"));
  }, []);
  async function run(dryRun:boolean) {
    if (busy || (!dryRun && !(await mcConfirm("确认双向同步？飞书中标记 deleted 的记录会在官网删除。")))) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await fetcher<Preview>(path,{method:"POST",body:JSON.stringify({dryRun,previewToken:preview?.planToken})},{timeoutMs:90_000});
      setPreview(dryRun ? result : undefined);
      if (!dryRun) setNotice(`已同步 ${result.applied} 条，剩余 ${result.remaining} 条。`);
    } catch (error) {
      setPreview(undefined);
      setNotice(error instanceof Error ? error.message : "同步失败，请重新预览");
    } finally { setBusy(false); }
  }
  return <details className="mc-panel site-disclosure p-4">
    <summary className="mc-title">飞书活动同步</summary>
    <div className="mt-3 grid gap-2">
    <p className="text-sm">使用独立同步表，A:H 设置为纯文本。A1:H1 表头为 {config?.headers.join("、")}。飞书新增活动请填写唯一的 sheet- 开头 ID。</p>
    <p className="text-sm">分类使用 weekly、festival、inter-school、offline、other。状态使用 planning、ongoing、ended、interrupted、canceled 或 deleted。保留同步 ID 与表格行，删除用 deleted。</p>
    {config && !config.configured && <p className="text-sm">待配置独立的活动同步应用和工作表。</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="mc-btn mc-btn-stone" disabled={busy||!config?.configured} onClick={()=>void run(true)}>预览更改</button>
      <button type="button" className="mc-btn" disabled={busy||!preview?.remaining||!!preview?.conflicts.length} onClick={()=>void run(false)}>同步活动</button>
    </div>
    {preview && <p className="text-sm">写入飞书 {preview.push} 条 · 读取到官网 {preview.pull} 条 · 冲突 {preview.conflicts.length} 条</p>}
    {!!preview?.conflicts.length && <p role="alert" className="break-all text-sm text-mc-red">请先核对这些同步 ID：{preview.conflicts.join("、")}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    </div>
  </details>;
}
