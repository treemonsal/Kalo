"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Flame } from "./flame";
import { motionDuration } from "./motion";

/** Long enough to see the flame catch and the number roll, short enough not to hold up the next card. */
const HOLD_MS = 3_000;
/** A tap right after it appears still belongs to the card that reached the goal. */
const GRACE_MS = 1_100;

/**
 * The goal of the day is reached: a flame catches fire and the day count rolls on. It lies above everything, also above an
 * open window, and never takes a tap: the next touch anywhere works as usual and sends it away.
 */
export default function StreakCelebration({ previous, days, onClose }: { previous: number; days: number; onClose: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useLayoutEffect(() => { try { layer.current?.showPopover?.(); } catch { /* Without the top layer it still lies above the page. */ } }, []);
  useEffect(() => {
    const since = performance.now();
    const leave = () => setLeaving(true);
    const touch = () => { if (performance.now() - since > GRACE_MS) leave(); };
    const timer = window.setTimeout(leave, HOLD_MS);
    addEventListener("pointerdown", touch, { capture: true, passive: true });
    addEventListener("keydown", touch, { capture: true });
    return () => { window.clearTimeout(timer); removeEventListener("pointerdown", touch, { capture: true }); removeEventListener("keydown", touch, { capture: true }); };
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => close.current(), motionDuration(220));
    return () => window.clearTimeout(timer);
  }, [leaving]);
  const label = days === 1 ? "Tag Streak" : "Tage Streak";
  return <div ref={layer} popover="manual" className="streak-feedback" role="status">
    <span className="sr-only">Tagesziel erreicht. {days} {label}.</span>
    <div className="streak-celebration" data-leaving={leaving || undefined} aria-hidden="true">
      <Flame size={96} />
      <span className="streak-count"><span className="streak-count-track"><span>{previous}</span><span>{days}</span></span></span>
      <strong>{label}</strong>
    </div>
  </div>;
}
