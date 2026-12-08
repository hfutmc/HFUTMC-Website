"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib";

// 首次访问强制跳转登录页
// 已登录 或 已选择游客身份 或 已在登录/注册页 则放行
const PUBLIC_PATHS = ["/login", "/register"];

export function GuestGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, hasGuestFlag } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  // mounted 用于区分 SSR 和客户端首次渲染
  // SSR 时直接放行 children（避免阻塞），客户端 mount 后再执行守卫逻辑
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (loading || !mounted) return;

    const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));

    // 已登录 或 在登录页 或 已选择游客身份 -> 放行
    if (user || isPublic || hasGuestFlag) {
      return;
    }

    // 首次访问且未登录未游客 -> 跳登录页
    router.replace("/login");
  }, [loading, user, hasGuestFlag, pathname, router, mounted]);

  // SSR 阶段直接渲染 children，不阻塞
  if (!mounted) return <>{children}</>;

  // 客户端 mount 后：加载中不阻塞渲染，只在需要跳转时跳转
  return <>{children}</>;
}
