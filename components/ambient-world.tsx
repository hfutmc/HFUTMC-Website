"use client";

import { useEffect } from "react";

const motes = Array.from({ length: 18 }, (_, index) => ({
  id: index,
  left: `${(index * 37 + 11) % 100}%`,
  delay: `${-(index * 1.7) % 12}s`,
  duration: `${10 + (index % 7) * 2}s`,
  size: `${2 + (index % 3) * 2}px`,
}));

/** 全站轻量环境特效：鼠标光照、滚动进度和漂浮经验粒子。 */
export function AmbientWorld() {
  useEffect(() => {
    const root = document.documentElement;

    const updateScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? window.scrollY / max : 0;
      root.style.setProperty("--scroll-progress", String(progress));
    };

    window.addEventListener("scroll", updateScroll, { passive: true });
    updateScroll();

    return () => {
      window.removeEventListener("scroll", updateScroll);
    };
  }, []);

  return (
    <div className="ambient-world" aria-hidden="true">
      <div className="ambient-world__cursor" />
      <div className="ambient-world__progress" />
      <div className="ambient-world__motes">
        {motes.map((mote) => (
          <i
            key={mote.id}
            style={{
              left: mote.left,
              animationDelay: mote.delay,
              animationDuration: mote.duration,
              width: mote.size,
              height: mote.size,
            }}
          />
        ))}
      </div>
    </div>
  );
}
