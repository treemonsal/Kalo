"use client";

import { useEffect, useRef } from "react";
import { haptic } from "./motion";

/** How long a finger rests before a quick menu opens. */
export const HOLD_MS = 420;

/**
 * After a hold the finger may slide straight into the menu and let go on an entry, without lifting in between.
 * Call it the moment the menu opens; it watches this one finger and then removes itself.
 */
export function slideIntoMenu() {
  let over: HTMLElement | null = null;
  let moved = false;
  const entry = (event: PointerEvent) => document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[role=menuitem]") ?? null;
  const mark = (next: HTMLElement | null) => {
    if (next === over) return;
    over?.removeAttribute("data-over");
    next?.setAttribute("data-over", "true");
    over = next;
    if (next) haptic();
  };
  const move = (event: PointerEvent) => { moved = true; mark(entry(event)); };
  const still = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
  const stop = () => {
    removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", stop); removeEventListener("touchmove", still);
    over?.removeAttribute("data-over");
  };
  const up = (event: PointerEvent) => { const chosen = moved ? entry(event) : null; stop(); chosen?.click(); };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", stop);
  // The page must not start scrolling under the menu.
  addEventListener("touchmove", still, { passive: false });
}

/** Arrow keys move through the entries of a menu, Home and End jump. */
export function menuKeys(event: React.KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[event.key];
  if (!step) return;
  event.preventDefault();
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next = Number.isFinite(step) ? (at + step + items.length) % items.length : step < 0 ? 0 : items.length - 1;
  items[next]?.focus();
}

/** Tap runs `onTap`, a rest runs `onHold`; scrolling away cancels the hold. A right click opens the same menu. */
export function useHold(onTap: () => void, onHold?: () => void) {
  const timer = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const cancel = () => window.clearTimeout(timer.current);
  const open = () => { cancel(); held.current = true; haptic(); onHold?.(); };
  return {
    onPointerDown: (event: React.PointerEvent) => {
      held.current = false;
      if (event.button !== 0 || !onHold) return;
      start.current = { x: event.clientX, y: event.clientY };
      cancel();
      timer.current = window.setTimeout(() => { open(); slideIntoMenu(); }, HOLD_MS);
    },
    onPointerMove: (event: React.PointerEvent) => { if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 10) cancel(); },
    onPointerUp: cancel, onPointerCancel: cancel, onPointerLeave: cancel,
    onContextMenu: (event: React.MouseEvent) => { if (!onHold) return; event.preventDefault(); if (!held.current) open(); },
    onClick: () => { cancel(); if (held.current) { held.current = false; return; } onTap(); },
  };
}
