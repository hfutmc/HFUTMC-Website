"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/** A brief End-like rift, deliberately subtle enough to keep navigation fast. */
export function WorldRouteTransition() {
  const pathname = usePathname();
  const [active, setActive] = useState(true);

  useEffect(() => {
    setActive(false);
    const frame = requestAnimationFrame(() => setActive(true));
    const timer = window.setTimeout(() => setActive(false), 380);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [pathname]);

  return (
    <div className="world-route-transition" data-active={active ? "true" : undefined} aria-hidden="true">
      <i className="world-route-transition__rift" />
      <i className="world-route-transition__signal" />
    </div>
  );
}
