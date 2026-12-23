"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type Ref } from "react";
import { dragOffset, sideways, swipeIntent, swipeStep, throwSlope } from "../../lib/swipe";
import { Icon } from "./icons";
import CardFace from "./card-face";
import { fitText, haptic, motionDuration, prefersReducedMotion, rolling, springs, stepSpring, TAP_MS, toss, type Spring } from "./motion";

type Sample = { x: number; y: number; time: number };
type Drag = { id: number; down: number; tap: boolean; x: number; y: number; offset: number; offsetY: number; width: number; intent: "pending" | "horizontal" | "vertical"; samples: Sample[] };
type Mode = "idle" | "drag" | "settle" | "toss";
export type FlashcardHandle = { fling: (known: boolean) => void };
export type CardContent = { key: string; question: string; answer: string; examples?: string; questionSide?: "front" | "back"; answerSide?: "front" | "back" };

type Props = {
  ref?: Ref<FlashcardHandle>;
  card: CardContent;
  /** The card that follows, shown underneath like the next card in a stack. */
  next?: CardContent;
  flipped: boolean;
  /** When this card comes back (undo), it enters from the side it was thrown to. */
  entry?: { key: string; from: -1 | 1 } | null;
  /** Shows the tap hint, only until the gesture is known. */
  hint?: boolean;
  /** Nudges the card once to the left and right, so the swipe and its two meanings are seen before reading anything. */
  demo?: boolean;
  onFlip: () => void;
  onSwipe: (known: boolean) => void;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * The card follows the finger 1:1 in every direction, keeps the release velocity, flies off along the path of the
 * swipe and can be caught again mid-flight. Only left and right rate it. The next card waits underneath and grows into place.
 */
export default function Flashcard({ ref, card, next, flipped, entry, hint, demo, onFlip, onSwipe }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const motion = useRef({ x: 0, y: 0, velocity: 0, velocityY: 0, frame: 0, mode: "idle" as Mode, swapping: false, fallback: 0, queued: [] as boolean[] });
  const suppressClick = useRef(false);
  /** When a finger last turned the card. The click that may follow is the same tap. */
  const tapped = useRef(-Infinity);
  /** How steep each card left, so taking it back brings it in along the same path. */
  const exits = useRef(new Map<string, number>());

  useEffect(() => {
    const state = motion.current;
    return () => { cancelAnimationFrame(state.frame); window.clearTimeout(state.fallback); };
  }, []);

  const wide = useRef(0);
  // Long text scrolls inside the card. A fade at the bottom shows that there is more.
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const mark = () => {
      wide.current = surface.current?.offsetWidth ?? 0;
      element.querySelectorAll<HTMLElement>(".card-copy").forEach(copy => {
        // The type reserves a few pixels more than its line; text that is really cut off misses most of a line.
        copy.dataset.overflow = String(copy.scrollHeight > copy.clientHeight + 6);
      });
      // Touch actions intersect with ancestors: allow native reading on a long visible face.
      const copy = surface.current?.querySelector<HTMLElement>(".card-copy");
      if (surface.current) surface.current.dataset.scrollable = copy?.dataset.overflow ?? "false";
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(element);
    const content = new MutationObserver(mark);
    content.observe(element, { subtree: true, childList: true, characterData: true });
    return () => { observer.disconnect(); content.disconnect(); };
  }, [card.key, card.question, card.answer, next?.key, flipped]);

  /** Measured when the size changes, not while painting: reading it there forces a full layout on every finger move. */
  function width() {
    return wide.current || surface.current?.offsetWidth || 360;
  }

  function paint(x: number, y = 0) {
    if (!Number.isFinite(x)) x = 0;
    if (!Number.isFinite(y)) y = 0;
    motion.current.x = x;
    motion.current.y = y;
    const element = stage.current;
    if (!element) return;
    const lean = sideways(x, y);
    element.style.setProperty("--drag", x + "px");
    element.style.setProperty("--drag-y", y + "px");
    element.style.setProperty("--tilt", clamp(x / 20, -9, 9) + "deg");
    element.style.setProperty("--known", String(clamp((lean - 10) / 75, 0, 1)));
    element.style.setProperty("--again", String(clamp((-lean - 10) / 75, 0, 1)));
    element.style.setProperty("--progress", String(clamp(Math.abs(x) / (width() * 0.55), 0, 1)));
  }

  function setMode(mode: Mode) {
    motion.current.mode = mode;
    if (stage.current) {
      stage.current.dataset.mode = mode;
      if (mode !== "settle") delete stage.current.dataset.demo;
    }
  }

  function run(step: (dt: number) => boolean) {
    cancelAnimationFrame(motion.current.frame);
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (!step(dt)) motion.current.frame = requestAnimationFrame(tick);
    };
    motion.current.frame = requestAnimationFrame(tick);
  }

  // Springs start from the current position and speed, so a new touch can always take over.
  function settle(velocity: number, spring: Spring = springs.settle, velocityY = 0) {
    const state = motion.current;
    if (prefersReducedMotion()) { paint(0); setMode("idle"); return; }
    setMode("settle");
    state.velocity = velocity;
    state.velocityY = velocityY;
    run(dt => {
      const across = stepSpring(state.x, state.velocity, 0, spring, dt);
      const down = stepSpring(state.y, state.velocityY, 0, spring, dt);
      state.velocity = across.velocity;
      state.velocityY = down.velocity;
      paint(across.x, down.x);
      if (Math.hypot(state.x, state.y) > 0.4 || Math.hypot(state.velocity, state.velocityY) > 8) return false;
      paint(0);
      setMode("idle");
      return true;
    });
  }

  function commit(known: boolean) {
    const state = motion.current;
    setMode("idle");
    state.swapping = true;
    if (stage.current) stage.current.dataset.swapping = "true";
    onSwipe(known);
    // If no new card arrives (for example the last card was rated), the card glides back.
    window.clearTimeout(state.fallback);
    state.fallback = window.setTimeout(() => {
      if (!state.swapping) return;
      state.queued = [];
      state.swapping = false;
      delete stage.current?.dataset.swapping;
      settle(0);
    }, 450);
  }

  function throwCard(known: boolean, velocity: number, velocityY = 0) {
    const state = motion.current;
    const sign = known ? 1 : -1;
    haptic();
    // A diagonal swipe leaves diagonally: the card keeps going where the hand sent it.
    const slope = throwSlope(state.x, state.y, velocity, velocityY, sign);
    exits.current.set(card.key, slope);
    if (prefersReducedMotion()) { commit(known); return; }
    setMode("toss");
    state.velocity = sign * Math.max(Math.abs(velocity), toss.minSpeed);
    const limit = width() * 1.2 + 80;
    run(dt => {
      // Further taps are waiting: this card makes room faster.
      state.velocity += sign * toss.acceleration * (state.queued.length ? 3 : 1) * dt;
      const step = state.velocity * dt;
      paint(state.x + step, state.y + Math.abs(step) * slope);
      if (Math.abs(state.x) < limit) return false;
      commit(known);
      return true;
    });
  }

  // A damped swing: about 50 px to the left, then to the right, then at rest. Any touch takes over immediately.
  useEffect(() => {
    if (!demo || prefersReducedMotion()) return;
    const timer = window.setTimeout(() => {
      if (motion.current.mode !== "idle") return;
      setMode("settle");
      // The demo only moves the card; the next card underneath stays blank, so no question shows early.
      const stage = surface.current?.closest<HTMLElement>(".card-stage");
      if (stage) stage.dataset.demo = "true";
      const end = () => { if (stage) delete stage.dataset.demo; };
      const duration = motionDuration(1600) / 1000;
      let time = 0;
      run(dt => {
        if (motion.current.mode !== "settle") { end(); return true; }
        time += dt;
        if (time >= duration) { paint(0); setMode("idle"); end(); return true; }
        paint(-52 * Math.sin((time / duration) * 2 * Math.PI) * (1 - time / duration * 0.35));
        return false;
      });
    }, 700);
    return () => window.clearTimeout(timer);
  // Only once, when the first card appears.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    fling: known => {
      const state = motion.current;
      if (state.mode === "drag") drag.current = null;
      // Fast repeated input is kept in order and thrown as soon as the next card is in place.
      if (state.mode === "toss" || state.swapping) { if (state.queued.length < 8) state.queued.push(known); return; }
      throwCard(known, 0);
    },
  }));

  // Runs before paint: the old card never shows up again at rest, so there is no flicker.
  useLayoutEffect(() => {
    const state = motion.current;
    cancelAnimationFrame(state.frame);
    window.clearTimeout(state.fallback);
    state.swapping = false;
    drag.current = null;
    delete stage.current?.dataset.swapping;
    if (surface.current) surface.current.style.transformOrigin = "";
    paint(0);
    setMode("idle");
    if (entry && entry.key === card.key) {
      state.queued = [];
      if (!prefersReducedMotion()) {
        paint(entry.from * (width() * 1.1), width() * 1.1 * (exits.current.get(card.key) ?? 0));
        settle(0, springs.enter);
      }
    } else if (state.queued.length) throwCard(state.queued.shift()!, 0);
  // Only a new card resets the motion.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.key]);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    const state = motion.current;
    if (state.swapping || !event.isPrimary || event.button !== 0) return;
    // Catching a card mid-flight takes it back into the hand.
    cancelAnimationFrame(state.frame);
    const moved = Math.hypot(state.x, state.y) > 6;
    suppressClick.current = state.mode === "toss" || state.mode === "settle" && moved;
    // The card turns around the point where it was grabbed, so that point stays under the finger. Only from rest: a new pivot would make a moving card jump.
    if (!moved && surface.current) {
      const box = surface.current.getBoundingClientRect();
      surface.current.style.transformOrigin = event.clientX - box.left + "px " + (event.clientY - box.top) + "px";
    }
    setMode("drag");
    drag.current = {
      id: event.pointerId, down: event.timeStamp, x: event.clientX, y: event.clientY, offset: state.x, offsetY: state.y, width: event.currentTarget.offsetWidth || width(),
      tap: event.pointerType === "touch" && !rolling(event.timeStamp) && event.target instanceof Element && event.target.closest(".card-flip") !== null,
      intent: moved ? "horizontal" : "pending", samples: [{ x: event.clientX, y: event.clientY, time: event.timeStamp }],
    };
    const target = event.target instanceof HTMLElement ? event.target.closest("button") ?? event.currentTarget : event.currentTarget;
    try { target.setPointerCapture(event.pointerId); } catch { /* Window release handlers also finish the gesture. */ }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (current.intent !== "horizontal") current.intent = intentOf(dx, dy);
    if (current.intent !== "horizontal") return;
    current.samples = [...current.samples.filter(sample => event.timeStamp - sample.time <= 90), { x: event.clientX, y: event.clientY, time: event.timeStamp }].slice(-6);
    // Finger tracking is direct even with reduced motion; only automatic animations are reduced.
    paint(dragOffset(current.offset + dx, current.width, true, true), current.offsetY + dy);
  }

  /** A card with long text scrolls up and down, every other card can be pushed around freely. */
  function intentOf(dx: number, dy: number) {
    if (surface.current?.dataset.scrollable === "true") return swipeIntent(dx, dy);
    return Math.hypot(dx, dy) >= 8 ? "horizontal" : "pending";
  }

  function release(event: Pick<PointerEvent, "pointerId" | "clientX" | "clientY" | "timeStamp">, cancelled = false) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (cancelled) { cancelAnimationFrame(motion.current.frame); suppressClick.current = true; paint(0); setMode("idle"); return; }
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (current.intent !== "horizontal") current.intent = intentOf(dx, dy);
    if (current.intent !== "pending") suppressClick.current = true;
    const recent = current.samples.find(sample => event.timeStamp - sample.time <= 105);
    const speed = (from: number, to: number) => recent ? clamp((to - from) / Math.max(12, event.timeStamp - recent.time), -2.4, 2.4) : 0;
    const bounded = speed(recent?.x ?? 0, event.clientX);
    const boundedY = speed(recent?.y ?? 0, event.clientY);
    const horizontal = current.intent === "horizontal";
    const travelled = horizontal ? current.offset + dx : motion.current.x;
    if (horizontal) paint(travelled, current.offsetY + dy);
    const step = horizontal ? swipeStep(sideways(travelled, motion.current.y), sideways(bounded, boundedY), current.width, true, true) : 0;
    // A busy phone sometimes sends no click after a tap, but letting go always arrives.
    if (current.tap && current.intent === "pending" && !suppressClick.current && event.timeStamp - current.down < TAP_MS) { tapped.current = event.timeStamp; onFlip(); }
    if (step) throwCard(step < 0, bounded * 1000, boundedY * 1000);
    else if (current.intent === "pending" && Math.hypot(travelled, motion.current.y) < 1) setMode("idle");
    else settle(horizontal ? bounded * 1000 : 0, springs.release, horizontal ? boundedY * 1000 : 0);
  }

  useEffect(() => {
    const up = (event: globalThis.PointerEvent) => release(event);
    const cancel = (event: globalThis.PointerEvent) => release(event, true);
    const reset = () => {
      if (!drag.current) return;
      drag.current = null; suppressClick.current = true;
      cancelAnimationFrame(motion.current.frame); paint(0); setMode("idle");
    };
    const visibility = () => { if (document.hidden) reset(); };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", reset); document.removeEventListener("visibilitychange", visibility);
    };
  });

  function flip(event: MouseEvent<HTMLButtonElement>) {
    const state = motion.current;
    if (event.detail && event.timeStamp - tapped.current < TAP_MS) return;
    if (state.swapping || state.mode === "toss" || (event.detail && suppressClick.current)) { suppressClick.current = false; return; }
    onFlip();
  }

  return <div className="card-stage" ref={stage} data-mode="idle">
    {next && <div className="card-under" aria-hidden="true">
      <span className="card-face"><span className="card-face-header"><span className="eyebrow">Frage</span></span>
        <span className="card-flip"><span className="card-copy" {...fitText(next.question)}>{next.question}</span><span className="card-hint">&nbsp;</span></span></span>
    </div>}
    <div
      ref={surface}
      className="flashcard"
      role="group" aria-label="Karteikarte"
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={event => release(event)}
      onPointerCancel={event => release(event, true)}
      onLostPointerCapture={event => release(event, true)}
    >
      <div className="card-faces" key={card.key} data-flipped={flipped}>
        <CardFace key={card.key} card={card} flipped={flipped} hint={hint} onFlip={flip} onBeforeExamples={() => {
          if (motion.current.mode === "toss" || motion.current.swapping) return false;
          cancelAnimationFrame(motion.current.frame); drag.current = null; paint(0); setMode("idle"); return true;
        }} />
      </div>
      <span className="swipe-stamp known" aria-hidden="true"><Icon kind="check" /> Kann ich</span>
      <span className="swipe-stamp again" aria-hidden="true"><Icon kind="repeat" /> Noch nicht</span>
    </div>
  </div>;
}
