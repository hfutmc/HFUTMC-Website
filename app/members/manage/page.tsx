"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// 成员管理已迁移到管理后台「成员管理」标签页，此路由直接跳转
export default function MembersManageRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/admin");
  }, [router]);
  return null;
}
