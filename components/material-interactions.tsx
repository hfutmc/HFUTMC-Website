"use client";

import { useEffect } from "react";

const SURFACE_SELECTOR = [
  ".mc-btn",
  ".site-nav-item",
  ".event-card",
  ".mc-card",
  ".home-feature-card",
  ".events-hub-card",
  ".prize-card",
  ".not-found-portal",
].join(", ");

function resetSurface(element: HTMLElement | null) {
  if (!element) return;
  element.style.setProperty("--material-x", "50%");
  element.style.setProperty("--material-y", "50%");
  element.style.setProperty("--material-mx", "0px");
  element.style.setProperty("--material-my", "0px");
  element.style.setProperty("--surface-rx", "0deg");
  element.style.setProperty("--surface-ry", "0deg");
  delete element.dataset.materialActive;
  delete element.dataset.materialPressed;
}

/**
 * Delegated pointer physics for public UI surfaces. Only the element currently
 * below the pointer is updated, avoiding React state and per-card listeners.
 */
export function MaterialInteractions() {
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;

    const root = document.documentElement;
    let active: HTMLElement | null = null;
    let frame = 0;
    let lastEvent: PointerEvent | null = null;

    const render = () => {
      frame = 0;
      const event = lastEvent;
      if (!event) return;

      root.style.setProperty("--pointer-x", `${event.clientX}px`);
      root.style.setProperty("--pointer-y", `${event.clientY}px`);

      const target = event.target instanceof Element
        ? event.target.closest<HTMLElement>(SURFACE_SELECTOR)
        : null;

      if (target !== active) {
        resetSurface(active);
        active = target;
      }
      if (!active) return;

      const rect = active.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      const nx = x - 0.5;
      const ny = y - 0.5;
      const isButton = active.matches(".mc-btn, .site-nav-item");

      active.dataset.materialActive = "true";
      active.style.setProperty("--material-x", `${(x * 100).toFixed(1)}%`);
      active.style.setProperty("--material-y", `${(y * 100).toFixed(1)}%`);
      active.style.setProperty("--material-mx", `${(nx * (isButton ? 3.5 : 0)).toFixed(2)}px`);
      active.style.setProperty("--material-my", `${(ny * (isButton ? 2.5 : 0)).toFixed(2)}px`);
      active.style.setProperty("--surface-rx", `${(-ny * 5).toFixed(2)}deg`);
      active.style.setProperty("--surface-ry", `${(nx * 6).toFixed(2)}deg`);
    };

    const onPointerMove = (event: PointerEvent) => {
      lastEvent = event;
      if (!frame) frame = requestAnimationFrame(render);
    };
    const onPointerDown = (event: PointerEvent) => {
      const button = event.target instanceof Element
        ? event.target.closest<HTMLElement>(".mc-btn")
        : null;
      if (!button) return;

      if (button !== active) {
        resetSurface(active);
        active = button;
      }

      const rect = button.getBoundingClientRect();
      const x = rect.width ? Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) : 0.5;
      const y = rect.height ? Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) : 0.5;
      button.dataset.materialActive = "true";
      button.dataset.materialPressed = "true";
      button.style.setProperty("--material-x", `${(x * 100).toFixed(1)}%`);
      button.style.setProperty("--material-y", `${(y * 100).toFixed(1)}%`);

      const impact = document.createElement("i");
      impact.className = "material-impact";
      impact.setAttribute("aria-hidden", "true");
      impact.style.left = `${(x * 100).toFixed(1)}%`;
      impact.style.top = `${(y * 100).toFixed(1)}%`;
      button.appendChild(impact);
      window.setTimeout(() => impact.remove(), 720);
    };
    const onPointerUp = () => {
      if (active) delete active.dataset.materialPressed;
    };
    const onPointerLeave = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastEvent = null;
      resetSurface(active);
      active = null;
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("pointerup", onPointerUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);

    return () => {
      cancelAnimationFrame(frame);
      resetSurface(active);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return null;
}
