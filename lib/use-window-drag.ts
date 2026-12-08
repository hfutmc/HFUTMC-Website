import { useEffect, useRef, useState, type PointerEvent } from "react";

const MARGIN = 8;

export function useWindowDrag() {
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number }>();

  function clamp(x: number, y: number) {
    const rect = panel.current?.getBoundingClientRect();
    if (!rect) return { x, y };
    return {
      x: Math.max(MARGIN, Math.min(x, window.innerWidth - rect.width - MARGIN)),
      y: Math.max(MARGIN, Math.min(y, window.innerHeight - rect.height - MARGIN)),
    };
  }

  useEffect(() => {
    function keepVisible() {
      setPosition((current) => current && clamp(current.x, current.y));
    }
    window.addEventListener("resize", keepVisible);
    return () => window.removeEventListener("resize", keepVisible);
  }, []);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest("button, a")) return;
    const rect = panel.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    setPosition(clamp(event.clientX - drag.current.x, event.clientY - drag.current.y));
  }

  function stop(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  return {
    panel,
    position,
    handle: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
    },
  };
}
