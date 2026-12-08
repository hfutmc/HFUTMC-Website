"use client";

import { use, useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  CheckCircleFilled,
  CompassOutlined,
  EditOutlined,
  GiftOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { fetcher, uploadFile, useAuth, getAvatarUrl } from "@/lib";
import { ALL_TAGS, ROLE_LABEL } from "@/types";
import type { Member } from "@/types";
import dynamic from "next/dynamic";
import { TagBadge } from "@/components/tag-badge";
import { Avatar } from "@/components/avatar";
import { MedalIcon } from "@/components/medal-icon";
import { formatBeijingTime } from "@/lib/time-format";

// 重型/弹窗组件按需加载：3D 皮肤预览（本就延迟挂载）、头像裁剪（react-easy-crop）、勋章/头像预览模态框
const SkinPreview = dynamic(() => import("@/components/skin-preview").then((m) => m.SkinPreview), { ssr: false });
const AvatarCrop = dynamic(() => import("@/components/avatar-crop").then((m) => m.AvatarCrop), { ssr: false });
const MedalPreviewModal = dynamic(() => import("@/components/medal-preview-modal").then((m) => m.MedalPreviewModal), { ssr: false });
const AvatarPreviewModal = dynamic(() => import("@/components/avatar-preview-modal").then((m) => m.AvatarPreviewModal), { ssr: false });

// 活动类型 → 分类详情页前缀（与各分类页面 slugPrefix 一致）
const EVENT_TYPE_SLUG: Record<string, string> = {
  weekly: "/weekly-events",
  festival: "/festival-events",
  "inter-school": "/inter-school-events",
  offline: "/offline-events",
  other: "/other-events",
};
// 活动记录默认折叠显示条数（记录多时展开全部，避免页面过长）
const SHOW_DEFAULT = 5;

interface OnboardingState {
  enabled: boolean;
  complete: boolean;
  completedCount: number;
  totalCount: number;
  totalReward: number;
  steps: Array<{
    key: "profile" | "avatar" | "registration" | "redemption";
    title: string;
    description: string;
    reward: number;
    href: string;
    completed: boolean;
    completed_at: string | null;
    points_awarded: number;
  }>;
}

export default function MemberDetailPage({ params }: { params: Promise<{ user: string }> }) {
  const { user } = use(params);
  const { user: currentUser, isAdmin } = useAuth();

  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  // 后台维护的标签库（默认内置 ALL_TAGS）
  const [allTags, setAllTags] = useState<string[]>([...ALL_TAGS]);

  // 编辑表单
  const [form, setForm] = useState({
    minecraft_username: "",
    qq_number: "",
    school: "",
    bio: "",
    tags: [] as string[],
    equipped_medals: [] as string[], // 佩戴的勋章（最多 5 个）
  });
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [restoringDefaultAvatar, setRestoringDefaultAvatar] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // 当前点击的勋章预览（medalKey + 名称），非空时弹出模态框
  const [preview, setPreview] = useState<{ key: string; title: string } | null>(null);
  // 头像大图预览是否打开
  const [avatarPreview, setAvatarPreview] = useState(false);
  // 活动记录是否展开全部（默认折叠，只显示最近几条）
  const [showAllRecords, setShowAllRecords] = useState(false);
  // 新用户引导：进度由后端持久化；关闭面板后入口仍保留到全部完成。
  const [showGuide, setShowGuide] = useState(false);
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  // 头像使用记录：当前来源状态 + 变更历史（可回退）
  const [avatarHistory, setAvatarHistory] = useState<{ id: number; avatar_url: string; source: string; created_at: string }[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [restoringId, setRestoringId] = useState<number | null>(null);

  // 3D 皮肤面板延迟挂载：先渲染信息卡等首屏内容，再加载重型的皮肤预览
  const [showSkin, setShowSkin] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShowSkin(true), 500);
    return () => clearTimeout(t);
  }, []);

  // 注册成功跳转至此（?guide=1）时展示新手引导条
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("guide") === "1") setShowGuide(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // 访问者是否为资料本人：以加载到的成员数字 ID 为准
  // （URL 支持数字 ID / LittleSkin 角色名 / 原版 ID，不能靠 URL 字符串判断"本人"）
  const isOwner = !!member && !!currentUser && currentUser.id === member.id;
  const canEdit = isOwner || isAdmin;

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await fetcher<Member>(`/api/members/${encodeURIComponent(user)}`, { cache: "no-store" });
      setMember(data);
      setForm({
        minecraft_username: data.minecraft_username,
        qq_number: data.qq_number,
        school: data.school,
        bio: data.bio,
        tags: data.tags || [],
        equipped_medals: data.equipped_medals || [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
      // 拉取后台标签库（自定义标签也能显示在编辑列表）
      fetcher<{ tags: string[] }>("/api/settings/member-tags", { cache: "no-store" })
        .then((d) => { if (d.tags?.length) setAllTags(d.tags); })
        .catch(() => {});
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // 头像使用记录加载（仅本人/管理员需要）
  async function loadAvatarHistory() {
    try {
      const d = await fetcher<{ items: { id: number; avatar_url: string; source: string; created_at: string }[] }>("/api/members/avatar/history");
      setAvatarHistory(d.items || []);
    } catch { /* 忽略，仅记录功能 */ }
  }

  async function loadOnboarding() {
    try {
      const state = await fetcher<OnboardingState>("/api/user/onboarding", { cache: "no-store" });
      setOnboarding(state);
    } catch {
      setOnboarding(null);
    }
  }

  useEffect(() => {
    if (!member || !currentUser || currentUser.id !== member.id) return;
    const timer = window.setTimeout(() => { void loadOnboarding(); }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.id, currentUser?.id]);

  // 回退到某条历史头像
  async function onRestoreHistory(id: number) {
    setRestoringId(id);
    setError("");
    try {
      const data = await fetcher<{ avatar_url: string }>("/api/members/avatar/restore", {
        method: "POST",
        body: JSON.stringify({ history_id: id }),
      });
      setMember((m) => (m ? { ...m, avatar_url: data.avatar_url } : m));
      await loadAvatarHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "回退失败");
    } finally {
      setRestoringId(null);
    }
  }

  async function onSave() {
    setSaving(true);
    setError("");
    try {
      const data = await fetcher<Member>(`/api/members/${encodeURIComponent(user)}`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setMember(data);
      await loadOnboarding();
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  // 选图 → 进入裁剪弹窗（原图过大直接拒绝，避免浏览器渲染卡死）
  function onAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setError("原图不能超过 20MB");
      return;
    }
    setError("");
    setCropFile(file);
  }

  // 裁剪确认 → 校验 ≤5MB → 上传（服务端 reencodeAvatar 会再压缩）
  async function onCropConfirm(blob: Blob) {
    if (blob.size > 5 * 1024 * 1024) {
      throw new Error("裁剪后图片超过 5MB，请缩小裁剪区域或降低缩放");
    }
    setUploadingAvatar(true);
    try {
      const avatarFile = new File([blob], "avatar.png", { type: "image/png" });
      const data = await uploadFile<{ avatar_url: string }>("/api/members/avatar", avatarFile);
      setMember((m) => (m ? { ...m, avatar_url: data.avatar_url } : m));
      await loadAvatarHistory();
      await loadOnboarding();
      setCropFile(null);
    } finally {
      setUploadingAvatar(false);
    }
  }

  // 恢复默认头像：清除自定义头像（avatar_url 置空），回到 LittleSkin 角色模型头像
  async function onRestoreAvatar() {
    setRestoringDefaultAvatar(true);
    setError("");
    try {
      const data = await fetcher<{ avatar_url: string }>("/api/members/avatar", { method: "DELETE" });
      setMember((m) => (m ? { ...m, avatar_url: data.avatar_url } : m));
      await loadAvatarHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "恢复角色模型头像失败");
      throw err;
    } finally {
      setRestoringDefaultAvatar(false);
    }
  }

  function toggleTag(t: string) {
    setForm((f) => ({
      ...f,
      tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t],
    }));
  }

  // 切换佩戴勋章（最多 5 个）
  function toggleEquip(key: string) {
    setForm((f) => {
      if (f.equipped_medals.includes(key)) {
        return { ...f, equipped_medals: f.equipped_medals.filter((k) => k !== key) };
      }
      if (f.equipped_medals.length >= 5) return f;
      return { ...f, equipped_medals: [...f.equipped_medals, key] };
    });
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel p-8 text-center">
          <span className="mc-title text-sm text-mc-text">
            加载中<span className="mc-loading-dot">.</span><span className="mc-loading-dot" style={{ animationDelay: "0.2s" }}>.</span><span className="mc-loading-dot" style={{ animationDelay: "0.4s" }}>.</span>
          </span>
        </div>
      </div>
    );
  }

  if (error && !member) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel p-8 text-center">
          <p className="text-sm text-mc-red">{error}</p>
          <Link href="/members" className="mc-btn mt-4 inline-block">返回列表</Link>
        </div>
      </div>
    );
  }

  if (!member) return null;

  // 默认皮肤与头像严格使用 LittleSkin 角色名，只有旧数据缺少该字段时才回退正版 ID。
  const skinName = member.littleskin_id || member.minecraft_username;

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      {/* 可随时关闭的新用户引导；未完成时头像角标和操作区入口会一直保留。 */}
      {isOwner && onboarding?.enabled && !onboarding.complete && showGuide && (
        <section className="onboarding-guide mc-panel mb-6" aria-label="新用户引导">
          <div className="onboarding-guide__header">
            <div>
              <span className="onboarding-guide__eyebrow"><CompassOutlined /> NEW PLAYER ROUTE</span>
              <h2 className="mc-title">欢迎加入 HFUT MC 社区</h2>
              <p>按自己的节奏熟悉网站；引导只提供建议，不会强制你进行任何操作。</p>
            </div>
            <button type="button" onClick={() => setShowGuide(false)} title="稍后再看">稍后再说 ×</button>
          </div>
          <div className="onboarding-guide__progress" aria-label={`已完成 ${onboarding.completedCount}/${onboarding.totalCount}`}>
            <i style={{ width: `${(onboarding.completedCount / onboarding.totalCount) * 100}%` }} />
          </div>
          <div className="onboarding-guide__summary">
            <span>{onboarding.completedCount} / {onboarding.totalCount} 已完成</span>
            <span><GiftOutlined /> 全程可获得 {onboarding.totalReward} 积分</span>
          </div>
          <ol className="onboarding-guide__steps">
            {onboarding.steps.map((step, index) => {
              const content = (
                <>
                  <span className="onboarding-guide__index">
                    {step.completed ? <CheckCircleFilled /> : String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="onboarding-guide__copy">
                    <b>{step.title}</b>
                    <small>{step.description}</small>
                  </span>
                  <span className="onboarding-guide__reward">+{step.reward} 积分</span>
                  {!step.completed && <RightOutlined className="onboarding-guide__arrow" />}
                </>
              );
              if (step.completed) return <li key={step.key} className="is-complete">{content}</li>;
              if (step.href === "profile") {
                return (
                  <li key={step.key}>
                    <button type="button" onClick={() => setEditing(true)}>{content}</button>
                  </li>
                );
              }
              if (step.href === "avatar") {
                return (
                  <li key={step.key}>
                    <button type="button" onClick={() => fileRef.current?.click()}>{content}</button>
                  </li>
                );
              }
              return <li key={step.key}><Link href={step.href}>{content}</Link></li>;
            })}
          </ol>
        </section>
      )}
      {/* 顶部信息卡 */}
      <div className="mc-panel mb-6 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {/* 头像 + 上传 */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setAvatarPreview(true)}
                className="cursor-pointer"
                title="查看大头像"
              >
                <Avatar
                  src={member.avatar_url || getAvatarUrl(member.littleskin_id || member.minecraft_username, 128)}
                  name={member.littleskin_id}
                  size={112}
                />
              </button>
              {canEdit && (
                <button
                  onClick={() => fileRef.current?.click()}
                  className="mc-btn mc-btn-stone absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center p-0 text-xs"
                  title="更换头像"
                  disabled={uploadingAvatar}
                >
                  {uploadingAvatar ? "…" : <EditOutlined />}
                </button>
              )}
              {isOwner && onboarding?.enabled && !onboarding.complete && (
                <button
                  type="button"
                  className="onboarding-avatar-badge"
                  onClick={() => setShowGuide(true)}
                  title={`新手引导 ${onboarding.completedCount}/${onboarding.totalCount}`}
                  aria-label={`打开新手引导，已完成 ${onboarding.completedCount}/${onboarding.totalCount}`}
                >
                  <CompassOutlined /> {onboarding.completedCount}/{onboarding.totalCount}
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={onAvatarChange}
              />
            </div>
            {canEdit && (
              <>
                <span className="text-xs text-mc-text-light">≤5MB</span>
                {/* 当前头像来源状态 */}
                <span className="mt-1 block text-xs text-mc-text-light">
                  {member.avatar_url ? "当前头像：自定义头像" : "当前头像：LittleSkin 角色模型（自动同步）"}
                </span>
                {member.avatar_url && (
                  <button
                    type="button"
                    onClick={() => { void onRestoreAvatar().catch(() => {}); }}
                    disabled={restoringDefaultAvatar}
                    className="mc-btn mc-btn-stone mt-1 px-2 py-1 text-xs"
                  >
                    {restoringDefaultAvatar ? "恢复中…" : "↺ 恢复角色模型头像"}
                  </button>
                )}
                {/* 头像使用记录（展开时加载） */}
                <button
                  type="button"
                  onClick={() => {
                    if (!showHistory) void loadAvatarHistory();
                    setShowHistory((v) => !v);
                  }}
                  className="mt-1 text-xs text-mc-green-dark hover:underline"
                >
                  {showHistory ? "收起头像记录" : "头像使用记录"}
                </button>
                {showHistory && (
                  <div className="mt-2 max-h-44 w-40 space-y-1 overflow-y-auto border-2 border-mc-text/15 p-2">
                    {avatarHistory.length === 0 ? (
                      <div className="text-xs text-mc-text-light">暂无记录</div>
                    ) : (
                      avatarHistory.map((h) => (
                        <div key={h.id} className="flex items-center gap-1.5 text-xs">
                          <img
                            src={h.source === "custom" && h.avatar_url ? h.avatar_url : getAvatarUrl(member.littleskin_id || member.minecraft_username, 24)}
                            alt=""
                            className="shrink-0 border-2 border-mc-text/20"
                            style={{ width: 22, height: 22 }}
                          />
                          <span className="flex-1 truncate text-mc-text-light">
                            {h.source === "custom" ? "自定义" : "角色模型"}
                            <span className="ml-0.5">· {formatBeijingTime(h.created_at)}</span>
                          </span>
                          <button
                            type="button"
                            disabled={restoringId === h.id}
                            onClick={() => onRestoreHistory(h.id)}
                            className="mc-btn mc-btn-stone px-1.5 py-0.5 text-xs"
                          >
                            {restoringId === h.id ? "…" : "使用"}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* 基本信息 */}
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="mc-title text-lg text-mc-text">
                {member.minecraft_username || member.littleskin_id}
              </h1>
              <span
                className="mc-tag text-xs"
                style={{
                  backgroundColor:
                    member.role === "super_admin" ? "var(--mc-gold)" :
                    member.role === "admin" || member.role === "web_dev" ? "var(--mc-cyan)" :
                    "var(--mc-green-dark)",
                  color: member.role === "super_admin" ? "var(--mc-text)" : "#fff",
                }}
              >
                {ROLE_LABEL[member.role]}
              </span>
              {isOwner && <span className="mc-tag mc-tag-ops text-xs">本人</span>}
            </div>

            {!editing ? (
              <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                <div><dt className="mc-title inline text-xs text-mc-text">LittleSkin 角色名: </dt><dd className="inline text-mc-text-light">{member.littleskin_id || "—"}</dd></div>
                <div><dt className="mc-title inline text-xs text-mc-text">原版 ID: </dt><dd className="inline text-mc-text-light">{member.minecraft_username || "—"}</dd></div>
                <div><dt className="mc-title inline text-xs text-mc-text">QQ 号: </dt><dd className="inline text-mc-text-light">{member.qq_number || "—"}</dd></div>
                <div><dt className="mc-title inline text-xs text-mc-text">学校: </dt><dd className="inline text-mc-text-light">{member.school || "—"}</dd></div>
              </dl>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="mc-title block text-xs text-mc-text">原版 ID</span>
                  <input
                    className="mc-input mt-1"
                    value={form.minecraft_username}
                    onChange={(e) => setForm({ ...form, minecraft_username: e.target.value })}
                  />
                </label>
                <label className="text-xs">
                  <span className="mc-title block text-xs text-mc-text">QQ 号</span>
                  <input
                    className="mc-input mt-1"
                    value={form.qq_number}
                    onChange={(e) => setForm({ ...form, qq_number: e.target.value })}
                  />
                </label>
                <label className="text-xs">
                  <span className="mc-title block text-xs text-mc-text">学校</span>
                  <input
                    className="mc-input mt-1"
                    value={form.school}
                    onChange={(e) => setForm({ ...form, school: e.target.value })}
                  />
                </label>
                <label className="text-xs sm:col-span-2">
                  <span className="mc-title block text-xs text-mc-text">自我介绍</span>
                  <textarea
                    className="mc-input mt-1 min-h-[80px]"
                    value={form.bio}
                    onChange={(e) => setForm({ ...form, bio: e.target.value })}
                  />
                </label>
              </div>
            )}
          </div>

          {/* 操作按钮 */}
          <div className="flex flex-col gap-2">
            {isOwner && onboarding?.enabled && !onboarding.complete && (
              <button type="button" onClick={() => setShowGuide(true)} className="onboarding-entry-button">
                <CompassOutlined /> 新手引导
                <span>{onboarding.completedCount}/{onboarding.totalCount}</span>
              </button>
            )}
            {canEdit && !editing && (
              <button onClick={() => setEditing(true)} className="mc-btn text-xs">
                <EditOutlined /> 编辑资料
              </button>
            )}
            {editing && (
              <>
                <button onClick={onSave} disabled={saving} className="mc-btn text-xs">
                  {saving ? "保存中" : "保存"}
                </button>
                <button
                  onClick={() => { setEditing(false); load(); }}
                  className="mc-btn mc-btn-stone text-xs"
                >
                  取消
                </button>
              </>
            )}
            <Link href="/members" className="mc-btn mc-btn-stone text-xs text-center">
              返回列表
            </Link>
          </div>
        </div>

        {/* 标签区 */}
        <div className="mt-4">
          <div className="mc-title mb-2 text-xs text-mc-text">身份组标签</div>
          {!editing ? (
            <div className="flex flex-wrap gap-2">
              {member.tags.length > 0 ? (
                member.tags.map((t) => <TagBadge key={t} tag={t} />)
              ) : (
                <span className="text-xs text-mc-text-light">暂无标签</span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {allTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleTag(t)}
                  className="identity-tag-option mc-tag"
                  data-selected={form.tags.includes(t) ? "true" : undefined}
                  aria-pressed={form.tags.includes(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 获奖勋章（编辑模式可佩戴，最多 5 枚） */}
        <div className="mt-4 border-t border-mc-text/15 pt-3">
          <div className="mc-title mb-2 text-xs text-mc-text">
            获奖勋章
            {(member.medals?.length ?? 0) > 0 && (
              <span className="ml-1 text-mc-text-light">
                {member.medals!.length} 枚
                {(member.equipped_medals || []).length > 0 && ` · 佩戴 ${(member.equipped_medals || []).length}/5`}
              </span>
            )}
          </div>
          {(member.medals?.length ?? 0) === 0 ? (
            <span className="text-xs text-mc-text-light">暂无勋章</span>
          ) : editing && canEdit ? (
            <div className="flex flex-wrap gap-2">
              {member.medals!.map((med) => {
                const eq = form.equipped_medals.includes(med.key);
                return (
                  <button
                    key={med.key}
                    type="button"
                    onClick={() => toggleEquip(med.key)}
                    title={med.label}
                    className="relative transition-transform hover:scale-110"
                  >
                    <MedalIcon medalKey={med.key} title={med.label} size={44} dimmed={!eq} />
                    {eq && (
                      <span
                        className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full text-xs"
                        style={{ backgroundColor: "var(--mc-gold)", color: "var(--mc-text)" }}
                      >
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {member.medals!.map((med) => (
                <button
                  key={med.key}
                  type="button"
                  title={med.label}
                  onClick={() => setPreview({ key: med.key, title: med.label })}
                  className="transition-transform hover:scale-110 active:scale-95"
                >
                  <MedalIcon
                    medalKey={med.key}
                    title={med.label}
                    size={44}
                    dimmed={!(member.equipped_medals || []).includes(med.key)}
                  />
                </button>
              ))}
            </div>
          )}
          {editing && canEdit && (
            <p className="mt-2 text-xs text-mc-text-light">
              点击勋章佩戴 / 取消佩戴，最多 5 枚，保存后生效
            </p>
          )}
        </div>
      </div>

      {/* 活动记录 + 3D 皮肤预览（左右两栏，同一面板） */}
      <div className="mc-panel mb-6 p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* 左：活动记录 */}
          <div>
            <div className="mc-title mb-1 text-sm text-mc-text">活动记录</div>
            <p className="mb-3 text-xs text-mc-text-light">
              共参与 {member.event_count ?? 0} 个活动
            </p>
            {member.activity_events && member.activity_events.length > 0 ? (
              <>
                {/* 折叠显示：默认最近几条，记录多时展开全部；展开后限制高度滚动 */}
                <ul className={`space-y-2 ${showAllRecords ? "max-h-64 overflow-y-auto pr-1" : ""}`}>
                  {(showAllRecords ? member.activity_events : member.activity_events.slice(0, SHOW_DEFAULT)).map((ev) => (
                    <li key={ev.event_id} className="flex items-center justify-between gap-2 text-xs">
                      <Link
                        href={`${EVENT_TYPE_SLUG[ev.type || "other"]}/${encodeURIComponent(ev.name)}`}
                        className="flex min-w-0 items-center gap-1.5 text-mc-text transition-colors hover:text-mc-green-dark"
                        title={`查看活动「${ev.name}」`}
                      >
                        <span aria-hidden>⚡</span>
                        <span className="truncate">{ev.name}</span>
                      </Link>
                      <span className="shrink-0 text-mc-text-light">
                        {ev.signed_at ? formatBeijingTime(ev.signed_at).slice(0, 10) : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
                {member.activity_events.length > SHOW_DEFAULT && (
                  <button
                    onClick={() => setShowAllRecords((v) => !v)}
                    className="mc-btn mt-3 w-full text-xs"
                  >
                    {showAllRecords ? "收起" : `展开全部（共 ${member.activity_events.length} 个活动）`}
                  </button>
                )}
              </>
            ) : (
              <p className="text-xs text-mc-text-light">暂未参与活动</p>
            )}
          </div>

          {/* 右：3D 皮肤预览 + 下载（与活动记录同高对齐） */}
          <div className="lg:border-l lg:border-mc-text/15 lg:pl-6">
            <div className="mc-title mb-1 text-sm text-mc-text">3D 皮肤预览</div>
            <p className="mb-4 text-xs text-mc-text-light">
              可拖拽旋转、滚轮缩放，点击下方按钮下载皮肤 PNG。
            </p>
            {showSkin && <SkinPreview player={skinName} />}
          </div>
        </div>
      </div>

      {error && (
        <div className="mc-panel p-3 text-sm text-mc-red" style={{ background: "rgba(212,56,44,0.1)" }}>
          {error}
        </div>
      )}

      {/* 头像裁剪弹窗 */}
      {cropFile && (
        <AvatarCrop
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onConfirm={onCropConfirm}
        />
      )}

      {/* 勋章预览模态框 */}
      {preview && (
        <MedalPreviewModal
          medalKey={preview.key}
          title={preview.title}
          onClose={() => setPreview(null)}
        />
      )}

      {/* 头像大图预览（本人/管理员且有自定义头像时显示"恢复默认头像"） */}
      {avatarPreview && member && (
        <AvatarPreviewModal
          src={member.avatar_url || getAvatarUrl(member.littleskin_id || member.minecraft_username, 256)}
          name={member.littleskin_id}
          showRestore={canEdit && !!member.avatar_url}
          onRestore={onRestoreAvatar}
          onClose={() => setAvatarPreview(false)}
        />
      )}
    </div>
  );
}
