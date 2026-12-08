"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { fetcher, uploadFile } from "@/lib";
import { PIXEL_IMAGE } from "@/lib/constants";

// 头像裁剪弹窗：选择图片后才加载（react-easy-crop 独立 chunk，不进后台首屏）
const AvatarCrop = dynamic(() => import("@/components/avatar-crop").then((m) => m.AvatarCrop), { ssr: false });

/** 后台：社区 Logo 设置（替换 + 裁剪 + 恢复默认） */
export function SettingsTab() {
  const [logoUrl, setLogoUrl] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [cropFile, setCropFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetcher<{ logo_url: string }>("/api/settings/logo")
      .then((d) => setLogoUrl(d.logo_url || ""))
      .catch(() => {});
  }, []);

  // 裁剪确认：上传到 R2 → 保存到 settings → 更新预览
  async function onCropConfirm(blob: Blob) {
    setSaving(true);
    setMsg("");
    try {
      const data = await uploadFile<{ url: string }>("/api/admin/upload", blob, "file");
      await fetcher("/api/admin/settings/logo", {
        method: "PUT",
        body: JSON.stringify({ logo_url: data.url }),
      });
      setLogoUrl(data.url);
      setCropFile(null);
      setMsg("Logo 已更新 ✓（刷新页面后导航栏与浏览器图标同步生效）");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function restoreDefault() {
    setSaving(true);
    setMsg("");
    try {
      await fetcher("/api/admin/settings/logo", {
        method: "PUT",
        body: JSON.stringify({ logo_url: "" }),
      });
      setLogoUrl("");
      setMsg("已恢复默认 Logo ✓");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "恢复失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* 当前 Logo 预览 */}
      <div className="mc-panel p-5">
        <h3 className="mc-title mb-3 text-sm text-mc-text">当前社区 Logo</h3>
        <div className="flex items-center gap-4">
          <div className="mc-panel flex h-28 w-28 items-center justify-center" style={{ background: "var(--mc-bg)" }}>
            <img
              src={logoUrl || PIXEL_IMAGE.COMMAND_BLOCK}
              alt="社区 Logo"
              className="h-24 w-24 object-contain"
              style={{ imageRendering: logoUrl ? "auto" : "pixelated" }}
            />
          </div>
          <div className="text-xs text-mc-text-light">
            <p>用于：导航栏左上角图标、浏览器标签页图标（favicon）。</p>
            <p className="mt-1">建议上传方形图片，裁剪时自动居中。</p>
          </div>
        </div>
      </div>

      {/* 操作区 */}
      <div className="mc-panel p-5">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            ref={inputRef}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setCropFile(f);
              e.target.value = "";
            }}
          />
          <button onClick={() => inputRef.current?.click()} disabled={saving} className="mc-btn text-xs">
            {saving ? "处理中..." : "选择图片并裁剪"}
          </button>
          <button onClick={restoreDefault} disabled={saving} className="mc-btn mc-btn-stone text-xs">
            恢复默认 Logo
          </button>
          {msg && <span className={`text-xs ${msg.includes("失败") || msg.includes("恢复") ? "text-mc-red" : "text-mc-green"}`}>{msg}</span>}
        </div>
      </div>

      {/* 裁剪弹窗（复用头像裁剪组件） */}
      {cropFile && (
        <AvatarCrop
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onConfirm={onCropConfirm}
        />
      )}
    </div>
  );
}
