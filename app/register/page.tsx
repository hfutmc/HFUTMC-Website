"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BankOutlined,
  BugOutlined,
  EditOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  LockOutlined,
  QqOutlined,
  SafetyCertificateOutlined,
  SafetyOutlined,
  SmileOutlined,
  SolutionOutlined,
  TrophyOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { PIXEL_IMAGE, useAuth } from "@/lib";

// 注册后注册页左侧「会怎么样」说明项
const BECOMES = [
  { icon: <SmileOutlined />, text: "自动获取角色头像和模型用于展示" },
  { icon: <SolutionOutlined />, text: "可以报名活动，并在报名时自动回填账号信息" },
  { icon: <TrophyOutlined />, text: "用于领取活动勋章以及积分，积分可兑换奖励" },
];

// 注册页左侧「不会怎么样」说明项
const NOT_BECOMES = [
  { icon: <SafetyCertificateOutlined />, text: "暴露你的其他信息（手机号和邮箱）" },
  { icon: <LockOutlined />, text: "暴露你的密码（哈希加盐加密，只允许单向匹配，超管也看不到）" },
  { icon: <BugOutlined />, text: "让 Mojang 移除 Herobrine" },
];

export default function RegisterPage() {
  const router = useRouter();
  const { register, user } = useAuth();

  const [littleskinID, setLittleskinID] = useState("");
  const [school, setSchool] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [qqNumber, setQqNumber] = useState("");
  const [bio, setBio] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // 注册成功标志：避免「已登录跳主页」逻辑覆盖新手引导跳转
  const [justRegistered, setJustRegistered] = useState(false);

  // 已登录用户访问注册页 → 跳回主页
  useEffect(() => {
    if (user && !justRegistered) router.replace("/hfutmc");
  }, [user, justRegistered, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const id = littleskinID.trim();
    if (id.length < 2 || id.length > 64) {
      setError("LittleSkin 角色名长度需在 2-64 字符之间");
      return;
    }
    if (!school.trim()) {
      setError("学校为必填项（用于活动报名时快速回填）");
      return;
    }
    if (password.length < 6 || password.length > 64) {
      setError("密码长度需在 6-64 位之间");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }

    setLoading(true);
    try {
      const data = await register(id, password, {
        school: school.trim(),
        qq_number: qqNumber.trim(),
        bio: bio.trim(),
      });
      // 新手引导：注册成功后进入个人资料页并展示引导提示，指引补全资料
      setJustRegistered(true);
      router.replace(`/members/${data.user.id}?guide=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "注册失败");
      setLoading(false);
    }
  }

  return (
    <div
      className="flex flex-1 items-center justify-center p-4"
      style={{ minHeight: "calc(100vh - 4rem)" }}
    >
      <div className="mc-panel w-full max-w-2xl p-6">
        {/* 头部 */}
        <div className="mb-5 flex flex-col items-center gap-2">
          <img src={PIXEL_IMAGE.BOOK_QUILL} alt="" width={64} height={64}
            className="auth-book-icon size-16 object-contain" />
          <h1 className="mc-title text-lg text-mc-text">注册 HFUT MC 账号</h1>
          <p className="text-xs text-mc-text-light">只需 LittleSkin 角色名，即可加入社区</p>
        </div>

        {/* 说明区 */}
        <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div
            className="mc-panel p-3"
            style={{ background: "var(--mc-bg)", boxShadow: "2px 2px 0 var(--mc-shadow)" }}
          >
            <div className="mc-title mb-2 flex items-center gap-1 text-xs text-mc-green-dark">
              <TrophyOutlined /> 注册后会怎么样？
            </div>
            <ul className="space-y-1.5 text-xs text-mc-text">
              {BECOMES.map((it, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span style={{ color: "var(--mc-green-dark)" }} className="mt-0.5">{it.icon}</span>
                  <span>{it.text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div
            className="mc-panel p-3"
            style={{ background: "var(--mc-bg)", boxShadow: "2px 2px 0 var(--mc-shadow)" }}
          >
            <div className="mc-title mb-2 flex items-center gap-1 text-xs text-mc-text">
              <SafetyOutlined /> 注册不会怎么样？
            </div>
            <ul className="space-y-1.5 text-xs text-mc-text">
              {NOT_BECOMES.map((it, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="mt-0.5 text-mc-text-light">{it.icon}</span>
                  <span>{it.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* 表单 */}
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">
              <UserOutlined /> LittleSkin 角色名 <span className="text-mc-red">*</span>
            </label>
            <input
              className="mc-input"
              value={littleskinID}
              onChange={(e) => setLittleskinID(e.target.value)}
              placeholder="例如：Steve_2033"
              autoComplete="username"
            />
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">
              <BankOutlined /> 学校 <span className="text-mc-red">*</span>
            </label>
            <input
              className="mc-input"
              value={school}
              onChange={(e) => setSchool(e.target.value)}
              placeholder="例如：合肥工业大学"
            />
            <p className="mt-1 text-xs text-mc-text-light">用于活动报名时快速回填</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mc-title mb-1 block text-xs text-mc-text">
                <LockOutlined /> 密码 <span className="text-mc-red">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPwd ? "text" : "password"}
                  className="mc-input pr-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-mc-text-light hover:text-mc-green-dark"
                  title={showPwd ? "隐藏密码" : "显示密码"}
                >
                  {showPwd ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                </button>
              </div>
            </div>
            <div>
              <label className="mc-title mb-1 block text-xs text-mc-text">
                <SafetyOutlined /> 确认密码 <span className="text-mc-red">*</span>
              </label>
              <input
                type={showPwd ? "text" : "password"}
                className="mc-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="再次输入密码"
                autoComplete="new-password"
              />
            </div>
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">
              <QqOutlined /> QQ 号 <span className="text-mc-text-light">（选填）</span>
            </label>
            <input
              className="mc-input"
              value={qqNumber}
              onChange={(e) => setQqNumber(e.target.value)}
              placeholder="用于发放奖励时联系你"
              inputMode="numeric"
            />
          </div>

          <div>
            <label className="mc-title mb-1 block text-xs text-mc-text">
              <EditOutlined /> 个人简介 <span className="text-mc-text-light">（选填）</span>
            </label>
            <textarea
              className="mc-input min-h-[64px]"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="简单介绍一下自己，例如喜欢的玩法、入坑时间……"
              maxLength={500}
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
            {loading ? "注册中..." : "注册并登录"}
          </button>
        </form>

        {/* 已有账号 */}
        <div className="mt-4 text-center text-xs text-mc-text-light">
          已有账号？
          <Link href="/login" className="ml-1 font-bold text-mc-green-dark hover:underline">
            去登录
          </Link>
        </div>
      </div>
    </div>
  );
}
