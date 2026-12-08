"use client";

import { useState } from "react";
import { CloseOutlined } from "@ant-design/icons";
import { fetcher } from "@/lib";

interface ChangePasswordModalProps {
  onClose: () => void;
}

/**
 * 修改密码模态框：当前密码 + 新密码 + 确认新密码
 * 校验规则与注册保持一致（6-64 位），成功后提示并关闭
 */
export function ChangePasswordModal({ onClose }: ChangePasswordModalProps) {
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (newPwd.length < 6 || newPwd.length > 64) {
      setError("新密码长度需在 6-64 字符之间");
      return;
    }
    if (newPwd !== confirm) {
      setError("两次输入的新密码不一致");
      return;
    }

    setSaving(true);
    try {
      await fetcher("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ old_password: oldPwd, new_password: newPwd }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "修改失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.6)" }}
      onClick={onClose}
    >
      <div
        className="mc-panel w-full max-w-sm p-6"
        style={{ background: "var(--mc-bg-panel)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <span className="mc-title text-sm text-mc-text">修改密码</span>
          <button onClick={onClose} className="mc-btn mc-btn-stone text-xs">
            <CloseOutlined /> 关闭
          </button>
        </div>

        {done ? (
          <div className="py-2 text-center">
            <p className="mb-4 text-sm text-mc-green-darker">密码修改成功</p>
            <button onClick={onClose} className="mc-btn text-xs">
              好的
            </button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            <label className="block text-xs">
              <span className="mc-title block text-xs text-mc-text">当前密码</span>
              <input
                type="password"
                className="mc-input mt-1 w-full"
                value={oldPwd}
                onChange={(e) => setOldPwd(e.target.value)}
                placeholder="请输入当前密码"
                required
                autoFocus
              />
            </label>
            <label className="block text-xs">
              <span className="mc-title block text-xs text-mc-text">新密码（6-64 位）</span>
              <input
                type="password"
                className="mc-input mt-1 w-full"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="请输入新密码"
                required
              />
            </label>
            <label className="block text-xs">
              <span className="mc-title block text-xs text-mc-text">确认新密码</span>
              <input
                type="password"
                className="mc-input mt-1 w-full"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="再次输入新密码"
                required
              />
            </label>

            {error && <p className="text-xs text-mc-red">{error}</p>}

            <button type="submit" disabled={saving} className="mc-btn w-full text-xs">
              {saving ? "提交中…" : "确认修改"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
