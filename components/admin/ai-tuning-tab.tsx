"use client";

import { useState, useEffect, useCallback } from "react";
import { fetcher } from "@/lib/fetcher";
import { LoadingBox } from "./admin-shared";
import { mcConfirm } from "@/lib/mc-modal-global";

interface AbsorbState {
  items?: Array<{ id: number; route: string; title: string; chars: number; absorbed_at: string }>;
  total_pages?: number;
  total_chars?: number;
}
interface AbsorbResult {
  message: string;
  results?: Array<{ route: string; title: string; chars: number }>;
  total_chars?: number;
}

// 飞书知识库对接状态
interface FeishuStatus {
  configured: boolean;
  app_id: string;
  spaces: Array<{ space_id: string; name: string }>;
  spaces_error?: string;
}
// 测试检索结果项（与 lib/feishu.ts 的 FeishuSearchItem 字段一致）
interface FeishuDoc {
  title: string;
  content: string;
  document_id: string;
  url: string;
  update_time: string;
}

export function AiTuningTab() {
  const [context, setContext] = useState("");
  const [savedContext, setSavedContext] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  // 网站吸收
  const [absorbing, setAbsorbing] = useState(false);
  const [absorbState, setAbsorbState] = useState<AbsorbState | null>(null);
  const [absorbMsg, setAbsorbMsg] = useState("");
  const [absorbErr, setAbsorbErr] = useState("");

  // 飞书知识库对接
  const [feishuStatus, setFeishuStatus] = useState<FeishuStatus | null>(null);
  const [feishuQuery, setFeishuQuery] = useState("");
  const [feishuSearching, setFeishuSearching] = useState(false);
  const [feishuResults, setFeishuResults] = useState<FeishuDoc[] | null>(null);
  const [feishuMsg, setFeishuMsg] = useState("");
  const [feishuErr, setFeishuErr] = useState("");

  useEffect(() => {
    loadContext();
    loadAbsorbState();
    loadFeishuStatus();
  }, []);

  async function loadContext() {
    setLoading(true);
    try {
      const data = await fetcher<{ context_text: string; updated_at: string }>(
        "/api/admin/ai-context",
      );
      const text = data.context_text || "";
      setContext(text);
      setSavedContext(text);
      setUpdatedAt(data.updated_at || "");
    } catch {
      setError("加载自定义上下文失败");
    } finally {
      setLoading(false);
    }
  }

  const loadAbsorbState = useCallback(async () => {
    try {
      const data = await fetcher<AbsorbState>("/api/admin/ai-absorb");
      setAbsorbState(data);
    } catch {
      // 静默
    }
  }, []);

  async function handleSave() {
    if (context === savedContext) { setMsg("未做修改"); return; }
    setSaving(true); setMsg(""); setError("");
    try {
      await fetcher("/api/admin/ai-context", { method: "PUT", body: JSON.stringify({ context_text: context }) });
      setSavedContext(context);
      setUpdatedAt(new Date().toLocaleString("zh-CN", { hour12: false }));
      setMsg("保存成功 ✓");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally { setSaving(false); }
  }

  async function handleClear() {
    if (!(await mcConfirm("确定要清除自定义上下文吗？AI 将恢复默认行为。"))) return;
    setSaving(true); setMsg(""); setError("");
    try {
      await fetcher("/api/admin/ai-context", { method: "DELETE" });
      setContext(""); setSavedContext(""); setUpdatedAt("");
      setMsg("已清除，AI 恢复默认 ✓");
    } catch (err) {
      setError(err instanceof Error ? err.message : "清除失败");
    } finally { setSaving(false); }
  }

  async function handleAbsorb() {
    if (!(await mcConfirm("将自动抓取网站 10 个页面的文本内容供冰糖学习。网站需处于运行状态，确定继续？"))) return;
    setAbsorbing(true); setAbsorbMsg(""); setAbsorbErr("");
    try {
      const result = await fetcher<AbsorbResult>("/api/admin/ai-absorb", { method: "POST" });
      setAbsorbMsg(result.message || "吸收完成");
      await loadAbsorbState();
    } catch (err) {
      setAbsorbErr(err instanceof Error ? err.message : "吸收失败");
    } finally { setAbsorbing(false); }
  }

  async function handleClearAbsorb() {
    if (!(await mcConfirm("确定清除所有吸收的网站内容吗？"))) return;
    setAbsorbing(true); setAbsorbMsg(""); setAbsorbErr("");
    try {
      await fetcher("/api/admin/ai-absorb", { method: "DELETE" });
      setAbsorbState(null);
      setAbsorbMsg("已清除吸收内容");
    } catch (err) {
      setAbsorbErr(err instanceof Error ? err.message : "清除失败");
    } finally { setAbsorbing(false); }
  }

  const loadFeishuStatus = useCallback(async () => {
    try {
      const data = await fetcher<FeishuStatus>("/api/admin/ai-feishu");
      setFeishuStatus(data);
    } catch {
      setFeishuStatus(null);
    }
  }, []);

  async function handleFeishuSearch() {
    const q = feishuQuery.trim();
    if (!q) { setFeishuErr("请输入要检索的关键词"); setFeishuMsg(""); return; }
    setFeishuSearching(true); setFeishuMsg(""); setFeishuErr(""); setFeishuResults(null);
    try {
      const data = await fetcher<{ items: FeishuDoc[]; total: number }>("/api/admin/ai-feishu", {
        method: "POST",
        body: JSON.stringify({ query: q, top_n: 5 }),
      });
      setFeishuResults(data.items);
      setFeishuMsg(data.total ? `检索到 ${data.total} 条相关文档` : "未检索到相关文档");
    } catch (err) {
      setFeishuErr(err instanceof Error ? err.message : "检索失败");
    } finally {
      setFeishuSearching(false);
    }
  }

  function formatFeishuTime(t: string): string {
    if (!t) return "";
    // 飞书可能返回毫秒时间戳字符串
    const n = Number(t);
    const d = new Date(Number.isFinite(n) && n > 1e12 ? n : t);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString("zh-CN", { hour12: false });
  }

  const changed = context !== savedContext;

  if (loading) return <LoadingBox />;

  return (
    <div>
      {msg && (
        <div className="mb-4 border-2 border-mc-green bg-green-50 p-3 text-xs text-mc-green">{msg}</div>
      )}
      {error && (
        <div className="mb-4 border-2 border-mc-red bg-red-50 p-3 text-xs text-mc-red">{error}</div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 编辑区 */}
        <div className="mc-panel p-4">
          <h3 className="mc-title mb-3 text-sm text-mc-text">编辑自定义上下文</h3>
          <p className="mb-2 text-sm text-mc-text-light">
            此处内容会注入到冰糖的 system prompt 中，用于自定义 AI 回答风格、补充知识等。
          </p>
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            className="mc-panel w-full border-2 p-3 text-xs text-mc-text outline-none focus:border-mc-green"
            style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff", minHeight: "240px" }}
            placeholder={`示例：
- 社区服务器每天凌晨 3:00 自动重启
- 大型活动报名截止时间为开始前 24 小时
- 推荐新人先看《社区新人指南》文档
- 冰糖回答风格要像 Minecraft 村民，偶尔穿插 "hmm"`}
            maxLength={5000}
          />
          <div className="mt-1 flex items-center justify-between">
            <span className="text-xs text-mc-text-light">{context.length}/5000</span>
          </div>
          <div className="mt-4 flex gap-2">
            <button onClick={handleSave} disabled={saving || !changed} className="mc-btn text-xs">
              {saving ? "保存中..." : "保存上下文"}
            </button>
            {changed && (
              <button onClick={() => { setContext(savedContext); setMsg(""); setError(""); }} className="mc-btn mc-btn-stone text-xs">
                撤销修改
              </button>
            )}
          </div>
        </div>

        {/* 当前状态 + 危险操作 */}
        <div className="space-y-4">
          <div className="mc-panel p-4">
            <h3 className="mc-title mb-3 text-sm text-mc-text">当前状态</h3>
            {savedContext ? (
              <>
                <div className="mb-2 flex items-center gap-2">
                  <span className="mc-tag text-xs" style={{ backgroundColor: "var(--mc-green)", color: "#fff" }}>已自定义</span>
                  {updatedAt && (
                    <span className="text-xs text-mc-text-light">
                      最后更新：{new Date(updatedAt).toLocaleString("zh-CN", { hour12: false })}
                    </span>
                  )}
                </div>
                <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words bg-mc-bg p-3 text-sm leading-relaxed text-mc-text-light">
                  {savedContext}
                </pre>
              </>
            ) : (
              <p className="text-xs text-mc-text-light">当前使用默认上下文。</p>
            )}
          </div>

          <div className="mc-panel p-4">
            <h3 className="mc-title mb-3 text-sm text-mc-red">危险操作</h3>
            <p className="mb-3 text-sm text-mc-text-light">
              清除后冰糖恢复默认行为，所有自定义上下文将被删除。
            </p>
            <button
              onClick={handleClear}
              disabled={!savedContext && !context}
              className="mc-btn text-xs"
              style={{ backgroundColor: "var(--mc-red)", color: "#fff", borderColor: "var(--mc-red-dark)" }}
            >
              清除所有自定义上下文
            </button>
          </div>
        </div>
      </div>

      {/* 网站内容吸收 */}
      <div className="mc-divider my-6" />
      <div className="mc-panel p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1">
            <h3 className="mc-title mb-1 text-sm text-mc-text">网站内容自动吸收</h3>
            <p className="text-sm text-mc-text-light">
              自动抓取以下页面的文本内容，供冰糖作为回答的知识来源。优先级低于自定义上下文和飞书文档。
            </p>
            <div className="mt-1 flex flex-wrap gap-1 text-xs text-mc-text-light">
              {["hfutmc", "events", "small 活动", "medium 活动", "large 活动", "prize-pool", "event-submission", "servers", "servers/overview", "members"].map((r) => (
                <span key={r} className="border border-mc-text/20 bg-mc-stone/10 px-1.5 py-0.5">{r}</span>
              ))}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            {absorbState && absorbState.total_pages ? (
              <span className="mc-tag text-xs" style={{ backgroundColor: "var(--mc-blue)", color: "#fff" }}>
                已吸收 {absorbState.total_pages} 页 · {absorbState.total_chars?.toLocaleString()} 字
              </span>
            ) : (
              <span className="text-xs text-mc-text-light">尚未吸收</span>
            )}
          </div>
        </div>

        {absorbMsg && (
          <div className="mt-3 border-2 border-mc-green bg-green-50 p-2 text-xs text-mc-green">{absorbMsg}</div>
        )}
        {absorbErr && (
          <div className="mt-3 border-2 border-mc-red bg-red-50 p-2 text-xs text-mc-red">{absorbErr}</div>
        )}

        {/* 已吸收页面列表 */}
        {absorbState?.items && absorbState.items.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr style={{ background: "var(--mc-text)" }}>
                  <th className="px-3 py-1.5 text-mc-bg">路由</th>
                  <th className="px-3 py-1.5 text-mc-bg">标题</th>
                  <th className="px-3 py-1.5 text-mc-bg">字符数</th>
                  <th className="px-3 py-1.5 text-mc-bg">吸收时间</th>
                </tr>
              </thead>
              <tbody>
                {absorbState.items.map((item) => (
                  <tr key={item.id} className="border-b border-mc-text/10">
                    <td className="px-3 py-1.5 text-mc-text font-mono text-xs">{item.route}</td>
                    <td className="px-3 py-1.5 text-mc-text-light">{item.title}</td>
                    <td className="px-3 py-1.5 text-mc-text-light">{item.chars.toLocaleString()}</td>
                    <td className="px-3 py-1.5 text-mc-text-light text-xs">
                      {new Date(item.absorbed_at).toLocaleString("zh-CN", { hour12: false })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex gap-2">
          <button onClick={handleAbsorb} disabled={absorbing} className="mc-btn text-xs">
            {absorbing ? "吸收中..." : "开始吸收网站内容"}
          </button>
          {absorbState?.total_pages ? (
            <button onClick={handleClearAbsorb} disabled={absorbing} className="mc-btn mc-btn-stone text-xs">
              清除吸收内容
            </button>
          ) : null}
        </div>
      </div>

      {/* 飞书知识库对接 */}
      <div className="mc-divider my-6" />
      <div className="mc-panel p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1">
            <h3 className="mc-title mb-1 text-sm text-mc-text">飞书知识库对接</h3>
            <p className="text-sm text-mc-text-light">
              冰糖回答前会检索社区飞书知识库文档，将命中段落注入上下文。可在此验证连接状态与检索效果。
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            {feishuStatus ? (
              feishuStatus.configured ? (
                <>
                  <span className="mc-tag text-xs" style={{ backgroundColor: "var(--mc-green)", color: "#fff" }}>
                    已配置（APP ID: {feishuStatus.app_id}）
                  </span>
                  {feishuStatus.spaces_error && (
                    <span role="status" className="max-w-xs text-right text-xs text-mc-red">
                      {feishuStatus.spaces_error}
                    </span>
                  )}
                  {!feishuStatus.spaces_error && feishuStatus.spaces.length === 0 && (
                    <span className="text-xs text-mc-text-light">应用当前没有可读取的知识库。</span>
                  )}
                  {feishuStatus.spaces.length > 0 && (
                    <span className="text-xs text-mc-text-light">
                      已连接 {feishuStatus.spaces.length} 个知识库：{feishuStatus.spaces.map((s) => s.name).join("、")}
                    </span>
                  )}
                </>
              ) : (
                <span className="mc-tag text-xs" style={{ backgroundColor: "var(--mc-red)", color: "#fff" }}>
                  未配置
                </span>
              )
            ) : (
              <span className="text-xs text-mc-text-light">加载中...</span>
            )}
          </div>
        </div>

        {feishuStatus && !feishuStatus.configured && (
          <div className="mt-3 border-2 border-mc-red bg-red-50 p-2 text-xs text-mc-red">
            尚未配置飞书应用。请在 <code className="font-mono">frontend/.env.local</code> 中设置
            <code className="font-mono"> FEISHU_APP_ID</code> 与 <code className="font-mono">FEISHU_APP_SECRET</code>（飞书开放平台创建应用，开通 Wiki 读取权限）后重启 dev 服务。
          </div>
        )}

        {feishuStatus?.configured && (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                value={feishuQuery}
                onChange={(e) => setFeishuQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleFeishuSearch(); }}
                className="mc-panel w-72 max-w-full border-2 px-3 py-1.5 text-xs text-mc-text outline-none focus:border-mc-green"
                style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff" }}
                placeholder="输入关键词测试检索，如：活动报名规则"
                maxLength={100}
              />
              <button onClick={handleFeishuSearch} disabled={feishuSearching} className="mc-btn text-xs">
                {feishuSearching ? "检索中..." : "测试检索"}
              </button>
            </div>

            {feishuMsg && (
              <div className="mt-3 border-2 border-mc-green bg-green-50 p-2 text-xs text-mc-green">{feishuMsg}</div>
            )}
            {feishuErr && (
              <div className="mt-3 border-2 border-mc-red bg-red-50 p-2 text-xs text-mc-red">{feishuErr}</div>
            )}

            {/* 检索结果列表 */}
            {feishuResults && feishuResults.length > 0 && (
              <div className="mt-3 space-y-2">
                {feishuResults.map((doc, i) => (
                  <div key={`${doc.document_id || doc.title}-${i}`} className="border border-mc-text/15 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-mc-text">{i + 1}. {doc.title}</span>
                      {doc.update_time && (
                        <span className="text-xs text-mc-text-light">更新于 {formatFeishuTime(doc.update_time)}</span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-mc-text-light">
                      {doc.content ? doc.content.substring(0, 200) : "（该文档内容无法读取，可能不是可检索的文本文档）"}
                      {doc.content && doc.content.length > 200 ? "..." : ""}
                    </p>
                    {doc.url && (
                      <a href={doc.url} target="_blank" rel="noreferrer" className="mc-link mt-1 inline-block text-xs">
                        在飞书中打开 ↗
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="mc-panel mt-4 p-4">
        <h3 className="mc-title mb-2 text-xs text-mc-text-light">上下文优先级</h3>
        <div className="space-y-1 text-sm text-mc-text-light">
          <div>1. <strong className="text-mc-gold">管理员自定义上下文</strong> — 最高优先级，手动编辑</div>
          <div>2. <strong className="text-mc-gold">飞书知识库</strong> — 检索匹配的文档段落（可在上方测试检索效果）</div>
          <div>3. <strong className="text-mc-gold">网站内容吸收</strong> — 自动抓取的页面文本</div>
          <div>4. <strong className="text-mc-gold">AI 内置知识</strong> — DeepSeek 模型预训练知识</div>
        </div>
      </div>
    </div>
  );
}
