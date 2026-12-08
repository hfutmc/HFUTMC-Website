"use client";

import { useRouter } from "next/navigation";

export function NavBackForward({ onNavigate }: { onNavigate?: () => void }) {
  const router = useRouter();

  return (
    <div className="site-history-controls" role="group" aria-label="浏览历史">
      <button type="button" className="site-history-button" aria-label="后退" title="后退"
        onClick={() => { onNavigate?.(); router.back(); }}>
        <span aria-hidden="true">←</span>
      </button>
      <button type="button" className="site-history-button" aria-label="前进" title="前进"
        onClick={() => { onNavigate?.(); router.forward(); }}>
        <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}
