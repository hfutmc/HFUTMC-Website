"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="zh-CN">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 p-8" style={{ backgroundColor: "var(--mc-bg)" }}>
        <h1 className="mc-title text-2xl text-mc-red">服务异常</h1>
        <p className="text-sm text-mc-text-light">请稍后重试</p>
        <button onClick={reset} className="mc-btn">
          重试
        </button>
      </body>
    </html>
  );
}
