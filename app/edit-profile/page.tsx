"use client";

import { useState, useEffect, useCallback } from "react";
import { fetcher, useAuth } from "@/lib";
import type { MeResp } from "@/types";
import { SettingOutlined } from "@ant-design/icons";

export default function EditProfilePage() {
  const { user, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  // 表单字段
  const [littleskinId, setLittleskinId] = useState("");
  const [minecraftUsername, setMinecraftUsername] = useState("");
  const [qqNumber, setQqNumber] = useState("");
  const [school, setSchool] = useState("");
  const [bio, setBio] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetcher<MeResp>("/api/auth/me");
      setLittleskinId(data.profile.littleskin_id || "");
      setMinecraftUsername(data.profile.minecraft_username || "");
      setQqNumber(data.profile.qq_number || "");
      setSchool(data.profile.school || "");
      setBio(data.profile.bio || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [user, load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError("");
    setMsg("");
    try {
      await fetcher(`/api/members/${user.id}`, {
        method: "PUT",
        body: JSON.stringify({
          littleskin_id: littleskinId,
          minecraft_username: minecraftUsername,
          qq_number: qqNumber,
          school,
          bio,
        }),
      });
      setMsg("资料已更新！");
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失败");
    } finally {
      setSaving(false);
    }
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel p-8 text-center">
          <span className="mc-title text-sm text-mc-text">加载中...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[88rem] p-6">
        <div className="mc-panel p-8 text-center text-sm text-mc-text-light">
          请先登录后再编辑资料。
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[88rem] p-6">
      <div className="mc-panel mb-6 p-6">
        <div className="flex items-center gap-4">
          <span className="text-4xl" aria-hidden><SettingOutlined /></span>
          <h1 className="mc-title text-xl text-mc-text">编辑资料</h1>
        </div>
      </div>

      <div className="mc-panel p-6">
        {error && (
          <div className="mb-4 border-2 border-mc-red bg-red-50 p-3 text-sm text-mc-red">{error}</div>
        )}
        {msg && (
          <div className="mb-4 border-2 border-mc-green bg-green-50 p-3 text-sm text-mc-green">{msg}</div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">LittleSkin 角色名</label>
            <input
              type="text"
              value={littleskinId}
              onChange={(e) => setLittleskinId(e.target.value)}
              className="mc-input w-full p-3 text-sm"
              style={{ borderColor: "var(--mc-text)" }}
              placeholder="你的 LittleSkin 角色名"
              maxLength={50}
            />
            <p className="mt-1 text-xs text-mc-text-light">修改后需用新 ID 重新登录</p>
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">Minecraft 用户名</label>
            <input
              type="text"
              value={minecraftUsername}
              onChange={(e) => setMinecraftUsername(e.target.value)}
              className="mc-input w-full p-3 text-sm"
              style={{ borderColor: "var(--mc-text)" }}
              placeholder="你的游戏ID"
              maxLength={50}
            />
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">QQ 号</label>
            <input
              type="text"
              value={qqNumber}
              onChange={(e) => setQqNumber(e.target.value)}
              className="mc-input w-full p-3 text-sm"
              style={{ borderColor: "var(--mc-text)" }}
              placeholder="你的QQ号"
              maxLength={20}
            />
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">学校</label>
            <input
              type="text"
              value={school}
              onChange={(e) => setSchool(e.target.value)}
              className="mc-input w-full p-3 text-sm"
              style={{ borderColor: "var(--mc-text)" }}
              placeholder="在读学校"
              maxLength={50}
            />
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">个人介绍</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="mc-input w-full p-3 text-sm"
              style={{ borderColor: "var(--mc-text)", minHeight: "100px" }}
              placeholder="介绍一下你自己吧"
              maxLength={500}
            />
          </div>

          <button type="submit" disabled={saving} className="mc-btn w-full text-sm">
            {saving ? "保存中..." : "保存修改"}
          </button>
        </form>
      </div>
    </div>
  );
}
