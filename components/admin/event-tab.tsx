"use client";

import { useBulkDelete } from "./bulk-delete";

import { useEffect, useState, useCallback, useRef } from "react";
import { fetcher, uploadFile } from "@/lib";
import { useUploadManager } from "@/lib/upload-manager";
import { EVENT_STATUS_LABEL, EVENT_TYPE_LABEL } from "@/types";
import type { EventItem, EventListResp, EventStatus, EventType } from "@/types";
import { parseEventFiles } from "@/lib/event-helpers";
import type { EventFile } from "@/lib/event-helpers";
import { LoadingBox, Th, Td } from "./admin-shared";

/** 勋章档位展示文案（参与章 + 金/银/铜名次章） */
const MEDAL_RANK_LABEL: Record<string, string> = {
  participation: "参与章",
  gold: "名次章(金)",
  silver: "名次章(银)",
  bronze: "名次章(铜)",
};
/** 勋章档位顺序 */
const MEDAL_RANKS = ["participation", "gold", "silver", "bronze"] as const;
import { mcConfirm } from "@/lib/mc-modal-global";
import { MentionEditor } from "@/components/mention-editor";
import { CloseOutlined, CameraOutlined, DeleteOutlined, EditOutlined, FolderOpenOutlined, PaperClipOutlined, TeamOutlined } from "@ant-design/icons";

/** 解析活动趣事 JSON → [{id, text}] */
function parseFunFacts(raw: unknown): { id: number; text: string }[] {
  try {
    const arr = JSON.parse(String(raw || "[]"));
    return Array.isArray(arr) ? arr.map((f, i) => ({ id: f?.id ?? Date.now() + i, text: String(f?.text ?? "") })) : [];
  } catch { return []; }
}

/**
 * 客户端图片压缩：最长边缩到 maxSize（默认 1920）以内，输出 JPEG（质量 0.85）。
 * 上传合影前调用，减小体积、加快加载。非图片文件原样返回。
 *
 * 健壮性处理（6MB 大 PNG 等场景）：
 * - 整体超时（15s）：解码/压缩太慢时回退原图，避免界面一直卡在"上传中"；
 * - toBlob 回调不触发（超大画布/部分浏览器）时按超时降级，不让 Promise 悬空；
 * - PNG/WebP/GIF 先铺白底再转 JPEG，避免透明区域变黑；
 * - 解码失败（超大图/损坏/不支持格式）回退原图，不让上传流程中断。
 */
function compressImage(file: File, maxSize = 1920): Promise<File> {
  return new Promise((resolve) => {
    if (!file.type.startsWith("image/")) { resolve(file); return; }

    let settled = false;
    let timeoutId = 0;
    // 只允许 resolve 一次（超时/回调/异常竞态下保证不悬空）
    const done = (f: File) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      resolve(f);
    };

    const img = new Image();
    const url = URL.createObjectURL(file);

    // 整体超时：15s 内未完成（解码慢 / toBlob 不回调）→ 用原图继续上传
    timeoutId = window.setTimeout(() => {
      console.warn("[compressImage] 压缩超时，使用原图:", file.name, file.size);
      URL.revokeObjectURL(url);
      done(file);
    }, 15_000);

    img.onload = () => {
      try {
        const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) { URL.revokeObjectURL(url); done(file); return; }
        // 透明图片先铺白底，避免 JPEG 不支持 alpha 时透明区域变黑
        if (file.type === "image/png" || file.type === "image/webp" || file.type === "image/gif") {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob((blob) => {
          URL.revokeObjectURL(url);
          done(blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file);
        }, "image/jpeg", 0.85);
      } catch (err) {
        // 压缩异常（如 canvas 尺寸超浏览器上限）→ 用原图
        console.warn("[compressImage] 压缩异常，使用原图:", err);
        URL.revokeObjectURL(url);
        done(file);
      }
    };
    // 浏览器解码失败（超大图/损坏/不支持格式）→ 用原图
    img.onerror = (e) => {
      console.warn("[compressImage] 图片解码失败，使用原图:", e);
      URL.revokeObjectURL(url);
      done(file);
    };
    img.src = url;
  });
}

const EMPTY_EVENT_FORM = {
  title: "",
  type: "weekly" as EventType,
  status: "planning" as EventStatus,
  host_name: "",
  submitter: "",
  registration_total: "",
  reward_description: "",
  start_time: "",
  end_time: "",
  content: "",
  featured: false, // 头条活动：分类页置顶 + 卡片头部金色标签
  funFacts: [] as { id: number; text: string }[],
  // 活动勋章分槽位：参与章 / 金 / 银 / 铜 各自选择的勋章 slug（空 = 该档位不发勋章）
  medalSlugs: { participation: "", gold: "", silver: "", bronze: "" } as Record<string, string>,
};

type EventSearchFilters = {
  keyword: string;
  host: string;
  timeFrom: string;
  timeTo: string;
};

const EMPTY_EVENT_FILTERS: EventSearchFilters = {
  keyword: "",
  host: "",
  timeFrom: "",
  timeTo: "",
};

function eventStatusBg(s: EventStatus): string {
  switch (s) {
    case "planning": return "var(--mc-gold)";
    case "ongoing": return "var(--mc-green)";
    case "ended": return "var(--mc-stone)"; // 已结束 → 灰色
    case "interrupted": return "var(--mc-red)";
    default: return "var(--mc-stone)";
  }
}

// 活动类型标签配色（与状态色区分开）
function eventTypeBg(t: EventType): string {
  switch (t) {
    case "weekly": return "var(--mc-green-dark)";      // 周常 → 绿
    case "festival": return "var(--mc-gold)";          // 节日 → 金
    case "inter-school": return "var(--mc-blue)";      // 多校联谊 → 蓝
    case "offline": return "#8e44ad";                  // 线下 → 紫
    case "other": return "var(--mc-stone)";            // 其他 → 灰
    default: return "var(--mc-stone)";
  }
}

export function EventTab() {
  const { uploads, addUpload } = useUploadManager();
  const [items, setItems] = useState<EventItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [eventFilters, setEventFilters] = useState<EventSearchFilters>(EMPTY_EVENT_FILTERS);
  const [filterBusy, setFilterBusy] = useState(false);
  const appliedFiltersRef = useRef<EventSearchFilters>(EMPTY_EVENT_FILTERS);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [photoEventId, setPhotoEventId] = useState<number | null>(null);
  const [photoList, setPhotoList] = useState<string[]>([]);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoMsg, setPhotoMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  // 报名玩家管理（手动添加 / 粘贴服务器日志自动识别统计 / 删除）
  const [playerEventId, setPlayerEventId] = useState<number | null>(null);
  const [playerList, setPlayerList] = useState<{ registration_id: number; name: string; school: string; is_user: boolean }[]>([]);
  const [manualName, setManualName] = useState("");
  const [logText, setLogText] = useState("");
  const [detected, setDetected] = useState<{ name: string; count: number }[] | null>(null);
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const [playerBusy, setPlayerBusy] = useState(false);
  const [playerMsg, setPlayerMsg] = useState("");
  // 活动文件管理（支持多文件）
  const [fileEventId, setFileEventId] = useState<number | null>(null);
  const [files, setFiles] = useState<EventFile[]>([]);
  const [newFileUrl, setNewFileUrl] = useState("");
  const [fileUploading, setFileUploading] = useState(false);
  const [fileMsg, setFileMsg] = useState("");
  // 活动编辑/新增
  const [editOpen, setEditOpen] = useState(false);
  const [editMode, setEditMode] = useState<"create" | "edit">("create");
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_EVENT_FORM);
  const [formSaving, setFormSaving] = useState(false);
  const [formMsg, setFormMsg] = useState("");
  // 勋章库（投稿库优先，其次历史活动勋章，最后内置）：供活动编辑时选择勋章
  const [medalLib, setMedalLib] = useState<{ slug: string; name: string; source: string; has?: Record<string, boolean> }[]>([]);
  // AI 综合评分批量生成
  const [aiScoreBusy, setAiScoreBusy] = useState(false);
  const [aiScoreMsg, setAiScoreMsg] = useState("");

  // 静默刷新：已有数据时不显示加载遮罩，避免操作后视图闪一下再等半天
  const load = useCallback(async (silent = false, filterOverride?: EventSearchFilters) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const activeFilters = filterOverride ?? appliedFiltersRef.current;
      const query = new URLSearchParams({ page: "1", page_size: "100" });
      if (activeFilters.keyword.trim()) query.set("keyword", activeFilters.keyword.trim());
      if (activeFilters.host.trim()) query.set("host", activeFilters.host.trim());
      if (activeFilters.timeFrom) query.set("time_from", activeFilters.timeFrom);
      if (activeFilters.timeTo) query.set("time_to", activeFilters.timeTo);
      const data = await fetcher<EventListResp>(`/api/events?${query.toString()}`);
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      if (!silent) {
        setItems([]);
        setTotal(0);
      }
    } finally { if (!silent) setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function applyEventFilters(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (eventFilters.timeFrom && eventFilters.timeTo && eventFilters.timeFrom > eventFilters.timeTo) {
      setError("开始日期不能晚于结束日期");
      return;
    }
    const next = { ...eventFilters };
    appliedFiltersRef.current = next;
    setFilterBusy(true);
    await load(true, next);
    setFilterBusy(false);
  }

  async function resetEventFilters() {
    const next = { ...EMPTY_EVENT_FILTERS };
    setEventFilters(next);
    appliedFiltersRef.current = next;
    setFilterBusy(true);
    await load(true, next);
    setFilterBusy(false);
  }

  // 加载勋章库（投稿库 / 历史活动 / 内置），用于活动勋章选择
  useEffect(() => {
    fetcher<{ builtin: { slug: string; name: string }[]; uploaded: { slug: string; name: string }[]; history: { slug: string; name: string }[] }>("/api/medals")
      .then((d) => {
        const all = [
          ...(d.uploaded || []).map((m) => ({ ...m, source: "uploaded" })),
          ...(d.history || []).map((m) => ({ ...m, source: "history" })),
          ...(d.builtin || []).map((m) => ({ ...m, source: "builtin" })),
        ];
        setMedalLib(all);
      })
      .catch(() => {});
  }, []);

  async function onStatusChange(ev: EventItem, status: EventStatus) {
    if (status === ev.status) return;
    setUpdatingId(ev.id);
    setError("");
    try {
      const updated = await fetcher<EventItem>(`/api/events/${ev.id}`, {
        method: "PUT", body: JSON.stringify({ status }),
      });
      setItems((arr) => arr.map((e) => (e.id === ev.id ? updated : e)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失败");
    } finally { setUpdatingId(null); }
  }

  // ===== 活动新增/编辑 =====
  function openCreate() {
    // 浅拷贝 medalSlugs，避免多个新增弹窗共享同一个对象引用导致状态串扰
    setForm({ ...EMPTY_EVENT_FORM, medalSlugs: { ...EMPTY_EVENT_FORM.medalSlugs } });
    setEditId(null);
    setEditMode("create");
    setFormMsg("");
    setEditOpen(true);
  }

  function openEdit(ev: EventItem) {
    setForm({
      title: ev.title,
      type: ev.type,
      status: ev.status,
      host_name: ev.host_name || "",
      submitter: ev.submitter || "",
      // 报名总数（显示值）→ 编辑后保存时后端自动反推覆盖值
      registration_total: String(ev.registration_count || 0),
      reward_description: ev.reward_description || "",
      start_time: ev.start_time || "",
      end_time: ev.end_time || "",
      content: ev.content || "",
      featured: Number((ev as any).featured) === 1,
      funFacts: parseFunFacts((ev as any).fun_facts),
      medalSlugs: {
        participation: "",
        gold: "",
        silver: "",
        bronze: "",
        ...((ev as any).medal_slugs || {}),
      },
    });
    setEditId(ev.id);
    setEditMode("edit");
    setFormMsg("");
    setEditOpen(true);
  }

  async function saveForm() {
    if (!form.title.trim()) { setFormMsg("活动名称不能为空"); return; }
    setFormSaving(true);
    setFormMsg("");
    try {
      if (editMode === "create") {
        const resp = await fetcher<any>("/api/events", {
          method: "POST",
          body: JSON.stringify({
            title: form.title,
            type: form.type,
            status: form.status,
            host_name: form.host_name,
            submitter: form.submitter,
            reward_description: form.reward_description,
            start_time: form.start_time || null,
            end_time: form.end_time || null,
            content: form.content,
            fun_facts: JSON.stringify(form.funFacts),
            featured: form.featured,
            medal_slugs: form.medalSlugs,
            registration_override: Math.max(0, parseInt(form.registration_total) || 0),
          }),
        });
        // 本地插入，无需等待全量刷新
        const created: EventItem = {
          ...(resp || {}),
          id: resp?.id,
          title: resp?.title || form.title,
          type: resp?.type || form.type,
          status: resp?.status || form.status,
          host_name: resp?.host_name || form.host_name,
          submitter: resp?.submitter || form.submitter,
          reward_description: resp?.reward_description || form.reward_description,
          start_time: resp?.start_time || null,
          end_time: resp?.end_time || null,
          content: resp?.content || "",
          image_urls: resp?.image_urls || "[]",
          fun_facts: resp?.fun_facts || "[]",
          medal_slugs: resp?.medal_slugs || {},
          likes: resp?.likes ?? 0,
          favorites: resp?.favorites ?? 0,
          registration_count: Number(resp?.registration_override) || 0,
          real_registration_count: 0,
        };
        setItems((arr) => [created, ...arr]);
        setTotal((value) => value + 1);
        window.dispatchEvent(new Event("mc:event-created"));
      } else if (editId !== null) {
        const updated = await fetcher<EventItem>(`/api/events/${editId}`, {
          method: "PUT",
          body: JSON.stringify({
            title: form.title,
            type: form.type,
            status: form.status,
            host_name: form.host_name,
            submitter: form.submitter,
            reward_description: form.reward_description,
            start_time: form.start_time || null,
            end_time: form.end_time || null,
            content: form.content,
            fun_facts: JSON.stringify(form.funFacts),
            featured: form.featured,
            medal_slugs: form.medalSlugs,
            registration_total: parseInt(form.registration_total) || 0,
          }),
        });
        // 本地替换该行
        setItems((arr) => arr.map((e) => (e.id === editId
          ? {
              ...updated,
              real_registration_count: e.real_registration_count || 0,
              registration_count: (e.real_registration_count || 0) + (Number(updated.registration_override) || 0),
            }
          : e)));
      }
      setEditOpen(false);
      setFormMsg("");
      setError("");
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : "保存失败");
    } finally {
      setFormSaving(false);
    }
  }

  const bulk = useBulkDelete("events", () => load(true));

  async function onDeleteEvent(ev: EventItem) {
    if (!(await mcConfirm(`确认删除活动「${ev.title}」？其报名/评论/评分记录会一并清理，不可恢复。`))) return;
    setError("");
    try {
      await fetcher(`/api/events/${ev.id}`, { method: "DELETE" });
      // 本地移除，立即生效
      setItems((arr) => arr.filter((x) => x.id !== ev.id));
      setTotal((value) => Math.max(0, value - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  function openPhotoManager(ev: EventItem) {
    setPhotoEventId(ev.id);
    const urls = (ev as any).image_urls || "[]";
    try {
      const arr = JSON.parse(urls);
      setPhotoList(Array.isArray(arr) ? arr.filter((u: unknown) => typeof u === "string" && u) : []);
    } catch { setPhotoList([]); }
    setPhotoMsg("");
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !photoEventId) return;
    setPhotoUploading(true);
    setPhotoMsg("");
    try {
      // 先压缩再上传（默认以首张作为活动卡片背景，第一张会显示"默认封面"标记）
      const compressed = await compressImage(file);
      const data = await uploadFile<{ url: string }>("/api/admin/upload", compressed, "file");
      setPhotoList((arr) => [...arr, data.url]);
      setPhotoMsg("上传成功 ✓（记得保存）");
    } catch (err) {
      setPhotoMsg(err instanceof Error ? err.message : "上传失败");
    } finally { setPhotoUploading(false); }
  }

  function removePhoto(index: number) {
    setPhotoList((arr) => arr.filter((_, i) => i !== index));
    setPhotoMsg("");
  }

  async function savePhotos() {
    if (!photoEventId) return;
    setPhotoUploading(true);
    setPhotoMsg("");
    try {
      await fetcher(`/api/events/${photoEventId}`, {
        method: "PUT", body: JSON.stringify({ image_urls: JSON.stringify(photoList) }),
      });
      setPhotoMsg("保存成功 ✓");
      load();
    } catch (err) {
      setPhotoMsg(err instanceof Error ? err.message : "保存失败");
    } finally { setPhotoUploading(false); }
  }

  // ===== 报名玩家管理 =====
  function openPlayerManager(ev: EventItem) {
    setPlayerEventId(ev.id);
    setManualName("");
    setLogText("");
    setDetected(null);
    setSelectedNames(new Set());
    setPlayerMsg("");
    setPlayerList([]);
    loadPlayers(ev.id);
  }

  async function loadPlayers(eventId: number) {
    setPlayerBusy(true);
    try {
      const data = await fetcher<{ players: { registration_id: number; name: string; school: string; is_user: boolean }[] }>(
        `/api/events/${eventId}/players`
      );
      setPlayerList(data.players || []);
    } catch (err) {
      setPlayerMsg(err instanceof Error ? err.message : "加载玩家失败");
    } finally { setPlayerBusy(false); }
  }

  /** 手动添加单个玩家 */
  async function addManualPlayer() {
    if (!playerEventId) return;
    const name = manualName.trim();
    if (!name) { setPlayerMsg("请输入玩家 ID"); return; }
    setPlayerBusy(true);
    setPlayerMsg("");
    try {
      const resp = await fetcher<{ message: string }>(`/api/events/${playerEventId}/players`, {
        method: "POST", body: JSON.stringify({ name }),
      });
      setPlayerMsg(resp.message || "已添加");
      setManualName("");
      loadPlayers(playerEventId);
    } catch (err) {
      setPlayerMsg(err instanceof Error ? err.message : "添加失败");
    } finally { setPlayerBusy(false); }
  }

  /** 粘贴服务器日志 → 自动识别玩家 ID 并统计（不落库，仅预览） */
  async function detectLog() {
    if (!playerEventId) return;
    if (!logText.trim()) { setPlayerMsg("请先粘贴服务器日志"); return; }
    setPlayerBusy(true);
    setPlayerMsg("");
    try {
      const resp = await fetcher<{ players: { name: string; count: number }[]; message?: string }>(
        `/api/events/${playerEventId}/players/detect`,
        { method: "POST", body: JSON.stringify({ log: logText }) }
      );
      setDetected(resp.players || []);
      setSelectedNames(new Set((resp.players || []).map((p) => p.name)));
      if (resp.message) setPlayerMsg(resp.message);
    } catch (err) {
      setPlayerMsg(err instanceof Error ? err.message : "日志解析失败");
    } finally { setPlayerBusy(false); }
  }

  function toggleName(name: string) {
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  }

  function toggleAllNames() {
    if (!detected) return;
    const all = detected.map((p) => p.name);
    setSelectedNames((prev) => (prev.size === all.length ? new Set() : new Set(all)));
  }

  /** 批量添加勾选的玩家 */
  async function addSelectedPlayers() {
    if (!playerEventId || selectedNames.size === 0) return;
    setPlayerBusy(true);
    setPlayerMsg("");
    try {
      const resp = await fetcher<{ message: string }>(`/api/events/${playerEventId}/players`, {
        method: "POST", body: JSON.stringify({ names: [...selectedNames] }),
      });
      setPlayerMsg(resp.message || "已批量添加");
      setSelectedNames(new Set());
      loadPlayers(playerEventId);
    } catch (err) {
      setPlayerMsg(err instanceof Error ? err.message : "批量添加失败");
    } finally { setPlayerBusy(false); }
  }

  /** 移除单个报名玩家 */
  async function removePlayer(regId: number) {
    if (!playerEventId) return;
    if (!(await mcConfirm("确认移除该玩家的报名记录？"))) return;
    setPlayerBusy(true);
    setPlayerMsg("");
    try {
      const resp = await fetcher<{ message: string }>(`/api/events/${playerEventId}/players`, {
        method: "DELETE", body: JSON.stringify({ registration_id: regId }),
      });
      setPlayerMsg(resp.message || "已移除");
      loadPlayers(playerEventId);
    } catch (err) {
      setPlayerMsg(err instanceof Error ? err.message : "移除失败");
    } finally { setPlayerBusy(false); }
  }

  // 已自动加入文件列表的上传 id（避免重复添加）
  const addedUploadsRef = useRef<Set<string>>(new Set());

  // 分片上传完成后，自动把文件加入当前活动的文件列表
  useEffect(() => {
    const done = uploads.find((u) => u.status === "done" && u.publicUrl && !addedUploadsRef.current.has(u.id));
    if (!done) return;
    addedUploadsRef.current.add(done.id);
    setFiles((arr) => [...arr, { name: done.filename || "活动文件", url: done.publicUrl! }]);
    setFileMsg(`「${done.filename}」上传完成 ✓（已加入列表，记得保存）`);
  }, [uploads]);

  // ===== 活动文件管理 =====
  function openFileManager(ev: EventItem) {
    setFileEventId(ev.id);
    setFiles(parseEventFiles((ev as any).file_url));
    setNewFileUrl("");
    setFileMsg("");
  }

  // 改用分片上传（addUpload）：大文件不经隧道、支持进度/暂停/续传，完成后自动加入列表
  // 上传前允许自定义文件命名
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingFileName, setPendingFileName] = useState("");
  const fileInputRef2 = useRef<HTMLInputElement>(null);

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !fileEventId) return;
    setPendingFile(file);
    setPendingFileName(file.name);
    setFileMsg("");
  }

  async function startPendingUpload() {
    if (!pendingFile || !fileEventId) return;
    setFileUploading(true);
    setFileMsg("");
    try {
      await addUpload(pendingFile, pendingFileName.trim());
      setPendingFile(null);
      setPendingFileName("");
      setFileMsg("已加入上传队列，完成后自动加入文件列表");
      if (fileInputRef2.current) fileInputRef2.current.value = "";
    } catch (err) {
      setFileMsg(err instanceof Error ? err.message : "上传失败");
    } finally { setFileUploading(false); }
  }

  function addFileByUrl() {
    const url = newFileUrl.trim();
    if (!url) { setFileMsg("请先填写文件 URL"); return; }
    const name = url.split("/").pop() || "活动文件";
    setFiles((arr) => [...arr, { name, url }]);
    setNewFileUrl("");
    setFileMsg("");
  }

  function removeFile(index: number) {
    setFiles((arr) => arr.filter((_, i) => i !== index));
  }

  async function saveFile() {
    if (!fileEventId) return;
    setFileUploading(true);
    setFileMsg("");
    try {
      // 空列表 → 清空活动文件；否则序列化为 JSON 数组
      const fileUrl = files.length === 0 ? "" : JSON.stringify(files);
      await fetcher(`/api/events/${fileEventId}`, {
        method: "PUT", body: JSON.stringify({ file_url: fileUrl }),
      });
      setFileMsg("保存成功 ✓");
      load();
    } catch (err) {
      setFileMsg(err instanceof Error ? err.message : "保存失败");
    } finally { setFileUploading(false); }
  }

  if (loading) return <LoadingBox />;

  /**
   * 批量生成 AI 综合评分：后端每批最多处理 5 场（串行调用模型），
   * 这里循环调用直到没有待评分的活动，避免单次请求超时。
   */
  async function generateAiScores() {
    if (aiScoreBusy) return;
    setAiScoreBusy(true);
    setAiScoreMsg("正在生成…");
    let done = 0;
    let failed = 0;
    try {
      for (let round = 0; round < 20; round++) {
        const res = await fetcher<{
          generated: Array<{ event_id: number; total_score: number }>;
          failed: Array<{ event_id: number; error: string }>;
          message?: string;
        }>(
          "/api/admin/events/ai-scores",
          { method: "POST", body: JSON.stringify({ limit: 5 }) },
          { timeoutMs: 300_000 },
        );
        done += res.generated.length;
        failed += res.failed.length;
        if (res.generated.length === 0 && res.failed.length === 0) break;
        setAiScoreMsg(`已生成 ${done} 场${failed ? `，失败 ${failed} 场` : ""}…`);
      }
      setAiScoreMsg(`完成：生成 ${done} 场${failed ? `，失败 ${failed} 场` : ""}`);
      await load(true);
    } catch (e: any) {
      setAiScoreMsg(e?.message || "生成失败");
    } finally {
      setAiScoreBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="mc-panel p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>{error}</div>
      )}

      {/* 新增活动 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="mc-title text-sm text-mc-text">活动列表</h3>
        <div className="flex items-center gap-2">
          {aiScoreMsg && <span className="text-xs text-mc-text-light">{aiScoreMsg}</span>}
          <button
            onClick={generateAiScores}
            disabled={aiScoreBusy}
            className="mc-btn text-xs"
            title="为已结束但还没评分过的活动批量生成 AI 综合评分"
          >
            {aiScoreBusy ? "生成中…" : "AI 评分批量生成"}
          </button>
          <button onClick={openCreate} className="mc-btn text-xs">+ 新增活动</button>
        </div>
      </div>

      <form className="admin-event-filter mc-panel p-4" onSubmit={applyEventFilters}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="mc-title text-xs text-mc-text">活动检索台</div>
            <p className="mt-1 text-xs text-mc-text-light">可组合活动名、主持人和活动时间范围进行搜索</p>
          </div>
          <span className="mc-tag admin-filter-count">{filterBusy ? "检索中…" : `共 ${total} 条`}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="block">
            <span className="mc-title text-xs text-mc-text-light">活动名称</span>
            <input
              className="mc-input mt-1"
              value={eventFilters.keyword}
              onChange={(e) => setEventFilters((prev) => ({ ...prev, keyword: e.target.value }))}
              placeholder="输入活动名称"
              aria-label="按活动名称搜索"
            />
          </label>
          <label className="block">
            <span className="mc-title text-xs text-mc-text-light">主持人</span>
            <input
              className="mc-input mt-1"
              value={eventFilters.host}
              onChange={(e) => setEventFilters((prev) => ({ ...prev, host: e.target.value }))}
              placeholder="输入主持人名称"
              aria-label="按主持人搜索"
            />
          </label>
          <label className="block">
            <span className="mc-title text-xs text-mc-text-light">开始日期</span>
            <input
              type="date"
              className="mc-input mt-1"
              value={eventFilters.timeFrom}
              onChange={(e) => setEventFilters((prev) => ({ ...prev, timeFrom: e.target.value }))}
              aria-label="活动开始日期下限"
            />
          </label>
          <label className="block">
            <span className="mc-title text-xs text-mc-text-light">结束日期</span>
            <input
              type="date"
              className="mc-input mt-1"
              value={eventFilters.timeTo}
              onChange={(e) => setEventFilters((prev) => ({ ...prev, timeTo: e.target.value }))}
              aria-label="活动结束日期上限"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="submit" className="mc-btn text-xs" disabled={filterBusy}>
            {filterBusy ? "搜索中…" : "搜索活动"}
          </button>
          <button type="button" className="mc-btn mc-btn-stone text-xs" onClick={resetEventFilters} disabled={filterBusy}>
            清空条件
          </button>
          <span className="text-xs text-mc-text-light">时间范围按“与活动时段有重叠”匹配</span>
        </div>
      </form>

      {/* 活动文件管理弹窗（支持多文件） */}
      {fileEventId && (
        <div className="mc-panel mb-4 p-4">
          <div className="flex items-center justify-between">
            <h3 className="mc-title text-sm text-mc-text">管理活动文件</h3>
            <button onClick={() => setFileEventId(null)} className="mc-btn mc-btn-stone text-xs">关闭</button>
          </div>

          {/* 文件列表 */}
          {files.length === 0 ? (
            <p className="mt-3 text-xs text-mc-text-light">当前没有活动文件</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {files.map((f, i) => (
                <li key={`${f.url}-${i}`} className="flex items-center gap-2 border-2 border-mc-text/20 p-2">
                  <span className="mc-title min-w-0 flex-1 truncate text-xs text-mc-text" title={f.url}><PaperClipOutlined /> {f.name}</span>
                  <a href={f.url} target="_blank" rel="noreferrer" className="mc-link shrink-0 text-xs">预览</a>
                  <button onClick={() => removeFile(i)} className="mc-btn mc-btn-stone shrink-0 px-2 py-1 text-xs">删除</button>
                </li>
              ))}
            </ul>
          )}

          {/* 上传文件（可选自定义命名）：选择按钮触发隐藏的 file input */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input type="file" ref={fileInputRef2} onChange={handleFilePick} className="hidden" />
            <button
              type="button"
              onClick={() => fileInputRef2.current?.click()}
              className="mc-btn text-xs"
              title="从本机选择文件上传"
            >
              <FolderOpenOutlined /> 选择文件上传
            </button>
            {pendingFile && (
              <>
                <span className="text-xs text-mc-text-light" title={pendingFile.name}>已选：{pendingFile.name}</span>
                <input
                  type="text"
                  value={pendingFileName}
                  onChange={(e) => setPendingFileName(e.target.value)}
                  placeholder="自定义文件名称（含扩展名）"
                  className="mc-panel flex-1 min-w-[180px] border-2 p-1.5 text-sm text-mc-text outline-none"
                  style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff" }}
                />
                <button onClick={startPendingUpload} disabled={fileUploading} className="mc-btn text-xs">
                  {fileUploading ? "上传中..." : "开始上传"}
                </button>
                <button onClick={() => { setPendingFile(null); setPendingFileName(""); if (fileInputRef2.current) fileInputRef2.current.value = ""; }} className="mc-btn mc-btn-stone text-xs">取消</button>
              </>
            )}
          </div>

          {/* 手动添加 URL */}
          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              value={newFileUrl}
              onChange={(e) => setNewFileUrl(e.target.value)}
              placeholder="https://... 手动添加文件 URL"
              className="mc-panel flex-1 border-2 p-2 text-sm text-mc-text outline-none"
              style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff" }}
            />
            <button onClick={addFileByUrl} className="mc-btn mc-btn-stone text-xs">添加</button>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <button onClick={saveFile} disabled={fileUploading} className="mc-btn text-xs">保存文件</button>
            {fileMsg && <span className={`text-xs ${fileMsg.includes("失败") ? "text-mc-red" : "text-mc-green"}`}>{fileMsg}</span>}
          </div>
        </div>
      )}

      {/* 照片编辑弹窗（可视化缩略图增删；首张自动作为活动卡片封面） */}
      {photoEventId && (
        <div className="mc-panel mb-4 p-4">
          <div className="flex items-center justify-between">
            <h3 className="mc-title text-sm text-mc-text">管理活动合影</h3>
            <button onClick={() => setPhotoEventId(null)} className="mc-btn mc-btn-stone text-xs">关闭</button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <input type="file" accept="image/*" ref={fileRef} onChange={handlePhotoUpload} className="text-sm" />
            <button onClick={() => fileRef.current?.click()} disabled={photoUploading} className="mc-btn text-xs ml-2">
              {photoUploading ? "上传中..." : "上传照片（自动压缩）"}
            </button>
          </div>

          {/* 缩略图网格：每张可单独删除；第 1 张为默认封面（列表卡片背景） */}
          {photoList.length === 0 ? (
            <p className="mt-3 text-xs text-mc-text-light">还没有合影照片，上传后首张将作为活动卡片封面</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {photoList.map((url, i) => (
                <div key={`${url}-${i}`} className="relative aspect-video overflow-hidden border-2 border-mc-text/20">
                  <img src={url} alt={`合影 ${i + 1}`} className="absolute inset-0 h-full w-full object-cover" />
                  <span
                    className="absolute left-1 top-1 rounded px-1 text-xs"
                    style={{ background: "rgba(10,18,6,0.7)", color: i === 0 ? "#ffd75e" : "#fff" }}
                  >
                    {i === 0 ? "⭐ 默认封面" : `图 ${i + 1}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    className="absolute right-1 top-1 rounded px-1.5 py-0.5 text-xs text-white transition-colors hover:bg-red-600"
                    style={{ background: "rgba(10,18,6,0.7)" }}
                    title="删除这张照片"
                  >
                    <CloseOutlined />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center gap-2">
            <button onClick={savePhotos} disabled={photoUploading} className="mc-btn text-xs">保存照片</button>
            {photoMsg && <span className={`text-xs ${photoMsg.includes("失败") ? "text-mc-red" : "text-mc-green"}`}>{photoMsg}</span>}
          </div>
        </div>
      )}

      {/* 报名玩家管理弹窗：手动添加 / 粘贴服务器日志自动识别统计并批量添加 / 移除 */}
      {playerEventId && (
        <div className="mc-panel mb-4 p-4">
          <div className="flex items-center justify-between">
            <h3 className="mc-title text-sm text-mc-text">管理报名玩家</h3>
            <button onClick={() => setPlayerEventId(null)} className="mc-btn mc-btn-stone text-xs">关闭</button>
          </div>

          {/* 手动添加单个玩家 */}
          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addManualPlayer(); }}
              placeholder="手动输入玩家 ID，如 MendelPeas"
              className="mc-panel flex-1 border-2 p-2 text-sm text-mc-text outline-none"
              style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff" }}
            />
            <button onClick={addManualPlayer} disabled={playerBusy} className="mc-btn text-xs">添加玩家</button>
          </div>

          {/* 粘贴服务器日志自动识别 */}
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between">
              <span className="mc-title text-xs text-mc-text">📋 服务器日志识别玩家（支持 joined/left the game 或 玩家 XX 加入/离开游戏）</span>
            </div>
            <textarea
              value={logText}
              onChange={(e) => setLogText(e.target.value)}
              rows={5}
              placeholder={"粘贴服务器日志，例如：\nMendelPeas joined the game\nNotch left the game\n玩家 Steve 加入了游戏"}
              className="mc-panel w-full border-2 p-2 text-xs text-mc-text outline-none"
              style={{ borderColor: "var(--mc-text)", backgroundColor: "#fff", fontFamily: "monospace" }}
            />
            <div className="mt-1 flex items-center gap-2">
              <button onClick={detectLog} disabled={playerBusy} className="mc-btn text-xs">识别玩家</button>
              {detected && detected.length > 0 && (
                <>
                  <span className="text-xs text-mc-text-light">识别到 {detected.length} 名玩家</span>
                  <button onClick={toggleAllNames} className="mc-btn mc-btn-stone text-xs">全选 / 取消</button>
                  <button onClick={addSelectedPlayers} disabled={playerBusy || selectedNames.size === 0} className="mc-btn text-xs" style={{ backgroundColor: "var(--mc-green)" }}>
                    ➕ 批量添加勾选的 {selectedNames.size} 名玩家
                  </button>
                </>
              )}
            </div>
            {detected && (
              <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {detected.map((p) => (
                  <li key={p.name} className="flex items-center gap-2 border-2 border-mc-text/20 p-1.5">
                    <input
                      type="checkbox"
                      checked={selectedNames.has(p.name)}
                      onChange={() => toggleName(p.name)}
                      className="h-3.5 w-3.5"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs text-mc-text" title={p.name}>{p.name}</span>
                    <span className="shrink-0 text-xs text-mc-text-light">出现 {p.count} 次</span>
                  </li>
                ))}
              </ul>
            )}
            {detected && detected.length === 0 && (
              <p className="mt-2 text-xs text-mc-text-light">未识别到玩家 ID，请检查日志格式</p>
            )}
          </div>

          {/* 当前报名玩家列表 */}
          <div className="mt-4">
            <div className="mb-1 flex items-center gap-2">
              <span className="mc-title text-xs text-mc-text">当前报名玩家（{playerList.length} 人）</span>
              {playerBusy && <span className="text-xs text-mc-text-light">处理中...</span>}
            </div>
            {playerList.length === 0 ? (
              <p className="text-xs text-mc-text-light">暂无报名玩家</p>
            ) : (
              <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {playerList.map((p) => (
                  <li key={p.registration_id} className="flex items-center gap-2 border-2 border-mc-text/20 p-1.5">
                    <span className="min-w-0 flex-1 truncate text-xs text-mc-text" title={p.name}>{p.name}</span>
                    <span className="shrink-0 rounded px-1 text-xs" style={{ background: p.is_user ? "rgba(139,186,74,0.25)" : "rgba(138,144,125,0.25)", color: p.is_user ? "var(--mc-green)" : "var(--mc-stone)" }}>
                      {p.is_user ? "成员" : "游客"}
                    </span>
                    <button
                      onClick={() => removePlayer(p.registration_id)}
                      className="mc-btn mc-btn-stone shrink-0 px-1.5 py-0.5 text-xs"
                      title="移除该玩家报名"
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {playerMsg && (
            <div className="mt-3">
              <span className={`text-xs ${playerMsg.includes("失败") || playerMsg.includes("未识别") ? "text-mc-red" : "text-mc-green"}`}>{playerMsg}</span>
            </div>
          )}
        </div>
      )}

      {bulk.toolbar(items.map(item => item.id))}
      {items.length === 0 ? (
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">暂无活动数据</div>
      ) : (
        <div className="mc-panel overflow-x-auto p-0">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead>
              <tr style={{ backgroundColor: "var(--mc-green-dark)" }}>
                <Th>活动名称</Th>
                <Th>类型</Th>
                <Th>状态</Th>
                <Th>主持者</Th>
                <Th>投稿人</Th>
                <Th>报名</Th>
                <Th>操作</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((ev) => (
                <tr key={ev.id} className="border-t-2 border-mc-text/20">
                  <Td>
                    <div className="flex items-center gap-1.5">
                      {bulk.select(ev.id, ev.title)}
                      {Number((ev as any).featured) === 1 && (
                        <span className="mc-tag shrink-0 whitespace-nowrap text-xs" style={{ backgroundColor: "var(--mc-gold)", color: "var(--mc-text)" }}>⭐ 头条</span>
                      )}
                      <span className="mc-title text-sm text-mc-text">{ev.title}</span>
                    </div>
                  </Td>
                  <Td>
                    <span
                      className="mc-tag whitespace-nowrap text-xs"
                      style={{ backgroundColor: eventTypeBg(ev.type), color: ev.type === "festival" ? "var(--mc-text)" : "#fff" }}
                    >
                      {EVENT_TYPE_LABEL[ev.type]}
                    </span>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className="mc-tag whitespace-nowrap text-xs"
                        style={{ backgroundColor: eventStatusBg(ev.status), color: ev.status === "planning" ? "var(--mc-text)" : "#fff" }}
                      >
                        {EVENT_STATUS_LABEL[ev.status]}
                      </span>
                      {/* 紧凑状态下拉 */}
                      <select value={ev.status} disabled={updatingId === ev.id}
                        onChange={(e) => onStatusChange(ev, e.target.value as EventStatus)}
                        className="min-h-9 rounded border border-mc-text/30 bg-mc-bg-panel px-2 text-base text-mc-text"
                        title="修改活动状态">
                        {(Object.keys(EVENT_STATUS_LABEL) as EventStatus[]).map((s) => (
                          <option key={s} value={s}>{EVENT_STATUS_LABEL[s]}</option>
                        ))}
                      </select>
                    </div>
                  </Td>
                  <Td><span className="text-sm text-mc-text-light">{ev.host_name || "—"}</span></Td>
                  <Td><span className="text-sm text-mc-text-light">{ev.submitter || "—"}</span></Td>
                  <Td><span className="text-sm text-mc-text-light">{ev.registration_count}</span></Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1">
                      <button onClick={() => openEdit(ev)} className="mc-btn mc-btn-stone text-xs"><EditOutlined /> 编辑</button>
                      <button onClick={() => onDeleteEvent(ev)} className="mc-btn text-xs" style={{ backgroundColor: "var(--mc-red)" }}><DeleteOutlined /> 删除</button>
                      <button onClick={() => openFileManager(ev)} className="mc-btn mc-btn-stone text-xs"><PaperClipOutlined /> 文件</button>
                      <button onClick={() => openPhotoManager(ev)} className="mc-btn mc-btn-stone text-xs"><CameraOutlined /> 照片</button>
                      <button onClick={() => openPlayerManager(ev)} className="mc-btn mc-btn-stone text-xs"><TeamOutlined /> 玩家</button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 新增/编辑活动模态框 */}
      {editOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.5)" }}
          onClick={() => setEditOpen(false)}
        >
          <div
            className="mc-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="mc-title text-base text-mc-text">
                {editMode === "create" ? "新增活动" : `编辑活动 #${editId}`}
              </h3>
              <button onClick={() => setEditOpen(false)} className="text-mc-text-light hover:text-mc-red"><CloseOutlined /></button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mc-title text-xs text-mc-text">活动名称 *</span>
                <input
                  className="mc-input mt-1"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="如：背刺 2025-03-07"
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">类型</span>
                <select
                  className="mc-input mt-1"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as EventType })}
                >
                  {(Object.keys(EVENT_TYPE_LABEL) as EventType[]).map((t) => (
                    <option key={t} value={t}>{EVENT_TYPE_LABEL[t]}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">状态</span>
                <select
                  className="mc-input mt-1"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as EventStatus })}
                >
                  {(Object.keys(EVENT_STATUS_LABEL) as EventStatus[]).map((s) => (
                    <option key={s} value={s}>{EVENT_STATUS_LABEL[s]}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">主持者</span>
                <input
                  className="mc-input mt-1"
                  value={form.host_name}
                  onChange={(e) => setForm({ ...form, host_name: e.target.value })}
                  placeholder="如：MendelPeas"
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">投稿人</span>
                <input
                  className="mc-input mt-1"
                  value={form.submitter}
                  onChange={(e) => setForm({ ...form, submitter: e.target.value })}
                  placeholder="如：MendelPeas"
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">报名数（可手动调整）</span>
                <input
                  type="number"
                  min={0}
                  className="mc-input mt-1"
                  value={form.registration_total}
                  onChange={(e) => setForm({ ...form, registration_total: e.target.value })}
                  title="显示的总报名数 = 真实报名 + 手动补充值"
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">奖励说明</span>
                <input
                  className="mc-input mt-1"
                  value={form.reward_description}
                  onChange={(e) => setForm({ ...form, reward_description: e.target.value })}
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">开始时间</span>
                <input
                  type="datetime-local"
                  className="mc-input mt-1"
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                />
              </label>

              <label className="block">
                <span className="mc-title text-xs text-mc-text">结束时间</span>
                <input
                  type="datetime-local"
                  className="mc-input mt-1"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                />
              </label>

              {/* 头条活动开关 */}
              <label className="flex items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                  className="h-4 w-4"
                />
                <span className="mc-title text-sm text-mc-text">
                  ⭐ 设为头条活动（分类列表页置顶为头条，卡片头部显示金色「头条」标签）
                </span>
              </label>

              <label className="block sm:col-span-2">
                <span className="mc-title text-xs text-mc-text">活动内容（支持 Markdown 语法与 @玩家名 提及）</span>
                <MentionEditor
                  className="mt-1"
                  value={form.content}
                  onChange={(v) => setForm({ ...form, content: v })}
                  placeholder="活动说明文字，支持 **加粗**、列表、链接等 Markdown 语法..."
                  minHeight={100}
                />
              </label>

              {/* 活动趣事（支持 @玩家名 提及，渲染时自动变成玩家资料组件） */}
              <label className="block sm:col-span-2">
                <span className="mc-title text-xs text-mc-text">活动趣事（输入 @ 可提及玩家，选择后自动插入）</span>
                <div className="mt-1 space-y-2">
                  {form.funFacts.map((f, idx) => (
                    <div key={f.id} className="flex items-start gap-2">
                      <MentionEditor
                        className="min-w-0 flex-1"
                        value={f.text}
                        onChange={(v) =>
                          setForm({ ...form, funFacts: form.funFacts.map((x, i) => (i === idx ? { ...x, text: v } : x)) })
                        }
                        placeholder={`趣事 ${idx + 1}...`}
                        minHeight={48}
                      />
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, funFacts: form.funFacts.filter((_, i) => i !== idx) })}
                        className="mc-btn mc-btn-stone shrink-0 px-2 py-1 text-xs"
                      >
                        删除
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, funFacts: [...form.funFacts, { id: Date.now() + Math.floor(Math.random() * 1000), text: "" }] })}
                    className="mc-btn mc-btn-stone text-xs"
                  >
                    + 添加趣事
                  </button>
                </div>
              </label>

              {/* 活动勋章：参与章 + 金/银/铜名次章，可从投稿库 / 历史活动 / 内置勋章中选择 */}
              <div className="sm:col-span-2">
                <span className="mc-title text-xs text-mc-text">活动勋章（分档位设置，留空 = 该档位不发勋章）</span>
                <div className="mt-2 space-y-2">
                  {MEDAL_RANKS.map((rank) => {
                    const slug = form.medalSlugs[rank];
                    const item = slug ? medalLib.find((m) => m.slug === slug) : undefined;
                    // 预览图：投稿库勋章固定用 participation 图；其余按档位图
                    const preview = item
                      ? item.source === "uploaded"
                        ? `/medals/uploaded/${encodeURIComponent(item.slug)}/participation.png`
                        : `/medals/${encodeURIComponent(item.slug)}/${encodeURIComponent(rank)}.png`
                      : "";
                    return (
                      <div key={rank} className="flex items-center gap-2 border-2 border-mc-text/20 p-1.5">
                        <span className="w-24 shrink-0 text-xs text-mc-text">{MEDAL_RANK_LABEL[rank]}</span>
                        {preview ? (
                          <img
                            src={preview}
                            alt={slug}
                            width={40}
                            height={40}
                            className="shrink-0 border-2 border-mc-text/30"
                            style={{ width: 40, height: 40, objectFit: "contain", imageRendering: "pixelated" }}
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-dashed border-mc-text/30 text-xs text-mc-text-light">无</span>
                        )}
                        <select
                          className="mc-input min-w-0 flex-1"
                          value={slug}
                          onChange={(e) => setForm({ ...form, medalSlugs: { ...form.medalSlugs, [rank]: e.target.value } })}
                        >
                          <option value="">（不设置）</option>
                          {medalLib
                            .filter((m) => !m.has || m.has[rank])
                            .map((m) => (
                              <option key={`${rank}-${m.source}-${m.slug}`} value={m.slug}>
                                {m.name}
                                {m.source === "uploaded" ? "（投稿库）" : m.source === "history" ? "（历史活动）" : "（内置）"}
                              </option>
                            ))}
                        </select>
                        {slug && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, medalSlugs: { ...form.medalSlugs, [rank]: "" } })}
                            className="mc-btn mc-btn-stone shrink-0 px-2 py-1 text-xs"
                          >
                            清空
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-1 text-xs text-mc-text-light">
                  投稿库勋章为 50x50 像素参与章；也可沿用历史活动或内置勋章，颁奖时按档位发放。
                </p>
              </div>
            </div>

            {formMsg && (
              <div className="mt-3 p-2 text-xs text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>{formMsg}</div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setEditOpen(false)} className="mc-btn mc-btn-stone text-xs">取消</button>
              <button onClick={saveForm} disabled={formSaving} className="mc-btn text-xs">
                {formSaving ? "保存中" : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
