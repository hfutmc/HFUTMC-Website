"use client";

import { useEffect } from "react";

export default function Error({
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
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8" style={{ minHeight: "60vh" }}>
      <div className="mc-panel p-6 text-center">
        <h2 className="mc-title text-lg text-mc-red">页面出错了</h2>
        <p className="mt-2 text-sm text-mc-text-light">{error.message ?? "未知错误"}</p>
      </div>
      <button onClick={reset} className="mc-btn">
        重试
      </button>
    </div>
  );
}
