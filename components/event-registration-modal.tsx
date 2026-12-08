"use client";

import { useState } from "react";
import { GoldOutlined } from "@ant-design/icons";
import { fetcher, useAuth } from "@/lib";
import type { EventItem } from "@/types";

interface Props {
  event: EventItem;
  onClose: () => void;
  onRegistered: (eventId: number) => void;
}

export function EventRegistrationModal({ event, onClose, onRegistered }: Props) {
  const { user, profile } = useAuth();
  const isLoggedIn = !!user;

  const [littleskinId, setLittleskinId] = useState(() => (user?.littleskin_id || ""));
  const [school, setSchool] = useState(() => (profile?.school || ""));
  const [submitting, setSubmitting] = useState(false);
  const [modalMsg, setModalMsg] = useState("");
  const [modalError, setModalError] = useState("");

  async function submitRegister() {
    if (!littleskinId.trim() || !school.trim()) {
      setModalError("请填写 LittleSkin 角色名和学校");
      return;
    }
    setSubmitting(true);
    setModalError("");
    try {
      await fetcher(`/api/events/${event.id}/register`, {
        method: "POST",
        body: JSON.stringify({ littleskin_id: littleskinId.trim(), school: school.trim() }),
      });
      setModalMsg("报名成功！");
      onRegistered(event.id);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "报名失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.5)" }} onClick={onClose}>
      <div className="mc-panel w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="mc-title text-sm text-mc-text">报名活动</h2>
        <p className="mt-1 text-xs text-mc-text-light">{event.title}</p>
        <div className="mc-divider mb-4 mt-3" />

        <div className="space-y-3">
          <label className="block">
            <span className="mc-title block text-xs text-mc-text">LittleSkin 角色名</span>
            <input className="mc-input mt-1" value={littleskinId} onChange={(e) => setLittleskinId(e.target.value)} placeholder="请输入 LittleSkin 角色名" disabled={isLoggedIn} />
          </label>
          <label className="block">
            <span className="mc-title block text-xs text-mc-text">学校</span>
            <input className="mc-input mt-1" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="请输入学校" />
          </label>
        </div>

        {isLoggedIn && <p className="mt-2 text-xs text-mc-text-light">LittleSkin 角色名将使用账号信息，请输入学校后报名。</p>}
        <p className="mt-2 text-xs" style={{ color: "var(--mc-gold)" }}>
          <GoldOutlined /> 报名成功即可获得 10 粒积分
        </p>
        {modalError && <p className="mt-3 text-xs text-mc-red">{modalError}</p>}
        {modalMsg && <p className="mt-3 text-xs text-mc-green-dark">{modalMsg}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button className="mc-btn mc-btn-stone text-xs" onClick={onClose}>关闭</button>
          <button className="mc-btn text-xs" onClick={submitRegister} disabled={submitting || !!modalMsg}>
            {submitting ? "提交中" : "确认报名"}
          </button>
        </div>
      </div>
    </div>
  );
}
