"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, PIXEL_IMAGE } from "@/lib";

function LoginForm() {
  const router = useRouter();
  const { login, enterAsGuest, user } = useAuth();

  const [littleskinID, setLittleskinID] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 已登录则跳主页
  useEffect(() => {
    if (user) router.replace("/hfutmc");
  }, [user, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!littleskinID.trim()) {
      setError("请输入 LittleSkin 角色名");
      return;
    }
    if (password.length < 6) {
      setError("密码至少 6 位");
      return;
    }

    setLoading(true);
    try {
      await login(littleskinID.trim(), password);
      router.replace("/hfutmc");
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setLoading(false);
    }
  }

  function onGuest() {
    enterAsGuest();
    router.replace("/hfutmc");
  }

  return (
    <div
      className="login-page flex flex-1 items-center justify-center p-4"
      style={{ minHeight: "calc(100vh - 4rem)" }}
    >
      <div className="mc-panel w-full max-w-md p-6">
        {/* logo: 书与笔 */}
        <div className="mb-6 flex flex-col items-center gap-3">
          <img
            src={PIXEL_IMAGE.BOOK_QUILL}
            alt=""
            width={64}
            height={64}
            className="auth-book-icon size-16 object-contain"
          />
          <h1 className="mc-title text-lg text-mc-text">登 录</h1>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">
              LittleSkin 角色名
            </label>
            <input
              className="mc-input"
              value={littleskinID}
              onChange={(e) => setLittleskinID(e.target.value)}
              placeholder="请输入 LittleSkin 角色名"
              autoComplete="username"
            />
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">密码</label>
            <input
              type="password"
              className="mc-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入密码"
              autoComplete="current-password"
            />
          </div>

          {error && (
            <div
              className="mc-panel border-mc-red p-2 text-xs text-mc-red"
              style={{ background: "rgba(212,56,44,0.1)" }}
            >
              {error}
            </div>
          )}

          <button type="submit" className="mc-btn w-full" disabled={loading}>
            {loading ? "处理中..." : "登 录"}
          </button>

          <button type="button" onClick={onGuest} className="mc-btn mc-btn-stone w-full">
            以游客身份访问
          </button>
        </form>

        {/* 注册入口 */}
        <div className="mt-4 text-center text-xs text-mc-text-light">
          没有账号？
          <Link href="/register" className="ml-1 font-bold text-mc-green-dark hover:underline">
            点我注册
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex flex-1 items-center justify-center">加载中...</div>}>
      <LoginForm />
    </Suspense>
  );
}
