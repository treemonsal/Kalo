import type { CSSProperties } from "react";
import { dimThemeColor } from "./theme";

/**
 * Shared motion rules for Kalo. CSS uses the matching tokens in globals.css (--ease-*, --t-*).
 *
 * Springs are described the way Apple does: `response` is roughly how long the motion takes,
 * `damping` 1 means no overshoot. Only motion that the hand started (a throw, a drag release)
 * may overshoot a little; everything else settles calmly.
 */
export type Spring = { response: number; damping: number };

/** Twenty percent more time for app motion. Keep --motion-scale in globals.css in sync. */
export const MOTION_SCALE = 1.2;
export const motionDuration = (milliseconds: number) => Math.round(milliseconds * MOTION_SCALE);

export const springs = {
  /** A card or element returning to rest, no overshoot. */
  settle: { response: 0.36 * MOTION_SCALE, damping: 1 },
  /** A released drag that carries momentum back, slight overshoot. */
  release: { response: 0.4 * MOTION_SCALE, damping: 0.82 },
  /** An element coming back into view (undo). */
  enter: { response: 0.42 * MOTION_SCALE, damping: 0.9 },
} satisfies Record<string, Spring>;

/** A throw keeps the finger's velocity and accelerates out of view (px/s and px/s²). */
export const toss = { minSpeed: 1500 / MOTION_SCALE, acceleration: 6000 / MOTION_SCALE ** 2 };

/** Advances a damped spring by dt seconds. Starts from the current value and velocity, so it can be interrupted. */
export function stepSpring(x: number, velocity: number, target: number, spring: Spring, dt: number) {
  const stiffness = (2 * Math.PI / spring.response) ** 2;
  const friction = 4 * Math.PI * spring.damping / spring.response;
  const next = velocity + (-stiffness * (x - target) - friction * velocity) * dt;
  return { x: x + next * dt, velocity: next };
}

export function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let hapticSwitch: HTMLLabelElement | null = null;

/**
 * A short tick, only for committed decisions. Android supports vibrate(). Safari on the iPhone does not, but since
 * iOS 18 toggling a native switch gives a system tick; an invisible switch outside the layout provides it.
 */
export function haptic() {
  if (typeof navigator === "undefined" || typeof document === "undefined") return;
  if (typeof navigator.vibrate === "function") { navigator.vibrate(8); return; }
  if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) return;
  if (!hapticSwitch) {
    hapticSwitch = document.createElement("label");
    hapticSwitch.setAttribute("aria-hidden", "true");
    hapticSwitch.style.cssText = "position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-100px;top:0";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    hapticSwitch.appendChild(input);
    document.body.appendChild(hapticSwitch);
  }
  hapticSwitch.click();
}

/** Large text gets smaller type, so long cards stay readable without overflowing. */
export function textSize(text: string): "xl" | "l" | "m" | "s" {
  const length = text.trim().length;
  if (length <= 40) return "xl";
  if (length <= 110) return "l";
  if (length <= 180) return "m";
  return "s";
}

/** Letters of the longest part that must stay on one line. */
export const longestWord = (text: string) => Math.max(1, ...(text.match(/[^\s\-\u2013\u2014]+[-\u2013\u2014]?/g) ?? []).map(part => part.length));

/**
 * Attributes of a text that is being learned: its size step and its longest word. The type then shrinks until that word
 * fits (.fit in styles/learning.css), because a word cut in two is harder to learn than a smaller one.
 */
export function fitText(text: string) {
  return { "data-size": textSize(text), "data-fit": "", style: { "--word": longestWord(text) } as CSSProperties };
}

/** True on devices with a precise pointer, where focusing a field does not pop up a keyboard. */
export function finePointer() {
  return typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;
}

const PRESSABLE = "button, .button, .chip, .first-way, .row-button, summary, .appearance label, .file-button";
/** A finger that lets go within this time has tapped; a click that arrives this soon after it belongs to the same tap. */
export const TAP_MS = 500;
/** A quick tap is over before the eye notices it, so the pressed look stays at least this long. */
const PRESS_MS = 110;

/**
 * The pressed look for every control, set from one place as [data-pressed]. It starts with the finger, survives quick
 * taps, and ends as soon as the finger scrolls away. On touch it waits a moment, so scrolling does not light up cards.
 */
function trackPress() {
  let current: { element: Element; x: number; y: number; since: number; timer: number } | null = null;
  const show = () => { if (current && !current.since) { current.since = performance.now(); current.element.setAttribute("data-pressed", "true"); } };
  const drop = () => { if (!current) return; window.clearTimeout(current.timer); current.element.removeAttribute("data-pressed"); current = null; };
  const down = (event: PointerEvent) => {
    drop();
    const element = event.target instanceof Element ? event.target.closest(PRESSABLE) : null;
    if (!element || event.button !== 0 || element.matches(":disabled, .card-flip")) return;
    current = { element, x: event.clientX, y: event.clientY, since: 0, timer: event.pointerType === "touch" ? window.setTimeout(show, 40) : 0 };
    if (event.pointerType !== "touch") show();
  };
  const move = (event: PointerEvent) => { if (current && Math.hypot(event.clientX - current.x, event.clientY - current.y) > 12) drop(); };
  const up = () => {
    if (!current) return;
    window.clearTimeout(current.timer);
    show();
    const { element, since } = current;
    current = null;
    window.setTimeout(() => element.removeAttribute("data-pressed"), Math.max(0, PRESS_MS - (performance.now() - since)));
  };
  // Choices tick like a native picker. The helper switch of haptic() fires the same event and must not answer itself.
  const change = (event: Event) => { if (event.target instanceof HTMLElement && event.target.matches("select, input[type=radio], input[type=checkbox]:not([switch])")) haptic(); };
  const click = (event: Event) => { if (event.target instanceof Element && event.target.closest(".chip, .star")) haptic(); };
  addEventListener("pointerdown", down, { capture: true, passive: true });
  addEventListener("pointermove", move, { capture: true, passive: true });
  addEventListener("pointerup", up, { capture: true, passive: true });
  addEventListener("pointercancel", drop, { capture: true, passive: true });
  addEventListener("change", change, { capture: true });
  addEventListener("click", click, { capture: true });
  return () => {
    drop();
    removeEventListener("pointerdown", down, { capture: true }); removeEventListener("pointermove", move, { capture: true });
    removeEventListener("pointerup", up, { capture: true }); removeEventListener("pointercancel", drop, { capture: true });
    removeEventListener("change", change, { capture: true }); removeEventListener("click", click, { capture: true });
  };
}

let press = { x: 0, y: 0, at: -Infinity };
let scrolled = -Infinity;

/** Whether something was still rolling at that moment. A finger that comes down then only stops it; browsers send no click for that on purpose. */
export const rolling = (time: number) => time - scrolled < 120;

/**
 * Remembers where the last press happened, so what it opens can grow out of that point, and whether the keyboard
 * is in use: focus rings are for keyboard users; after a tap they only flash a blue circle around a button.
 */
export function trackInput() {
  const root = document.documentElement;
  const pointer = (event: PointerEvent) => { press = { x: event.clientX, y: event.clientY, at: performance.now() }; delete root.dataset.keyboard; };
  const key = (event: KeyboardEvent) => { if (["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " "].includes(event.key)) root.dataset.keyboard = "true"; };
  const scroll = () => { scrolled = performance.now(); };
  addEventListener("scroll", scroll, { capture: true, passive: true });
  addEventListener("pointerdown", pointer, { capture: true, passive: true });
  addEventListener("keydown", key, { capture: true });
  const stopPress = trackPress();
  return () => { stopPress(); removeEventListener("scroll", scroll, { capture: true }); removeEventListener("pointerdown", pointer, { capture: true }); removeEventListener("keydown", key, { capture: true }); };
}

/**
 * Lets an element grow out of the point that was just pressed, so the eyes follow it instead of searching for it.
 * Without a recent press (back gesture, keyboard) it grows from its own centre. Reduced motion: a short fade.
 */
export function growFromPress(element: HTMLElement, duration = 260) {
  if (typeof element.animate !== "function") return;
  if (prefersReducedMotion()) { element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); return; }
  const box = element.getBoundingClientRect();
  const recent = performance.now() - press.at < 900;
  const x = recent ? Math.max(0, Math.min(box.width, press.x - box.left)) : box.width / 2;
  const y = recent ? Math.max(0, Math.min(box.height, press.y - box.top)) : box.height / 2;
  const origin = x + "px " + y + "px";
  element.dataset.origin = origin;
  element.animate([
    { opacity: 0, transform: "scale(.9)", transformOrigin: origin },
    { opacity: 1, transform: "scale(1)", transformOrigin: origin },
  ], { duration: motionDuration(duration), easing: "cubic-bezier(.2,.8,.2,1)" });
}

/** Leaves the way it came: shrinks back into the point it grew out of. Resolves when it is gone. */
export function shrinkToPress(element: HTMLElement, duration = 170): Promise<void> {
  if (typeof element.animate !== "function" || prefersReducedMotion()) return Promise.resolve();
  const origin = element.dataset.origin ?? "50% 50%";
  return element.animate([
    { opacity: 1, transform: "scale(1)", transformOrigin: origin },
    { opacity: 0, transform: "scale(.9)", transformOrigin: origin },
  ], { duration: motionDuration(duration), easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished.then(() => undefined, () => undefined);
}

/**
 * A window can be pulled down and thrown away like a sheet. It follows the finger, resists upwards, and leaves when it
 * was pulled far or fast enough; its own cancel handler then closes it, exactly as Escape does.
 */
function pullToClose(element: HTMLDialogElement) {
  let pull: { id: number; y: number; dy: number; lastY: number; lastAt: number; speed: number; active: boolean } | null = null;
  let swallow = false;
  const down = (event: PointerEvent) => {
    swallow = false;
    if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest("button, a, input, textarea, select, label, .examples-copy, .crop-frame")) return;
    const box = element.getBoundingClientRect();
    if (event.clientY < box.top || event.clientY > box.bottom || event.clientX < box.left || event.clientX > box.right) return;
    pull = { id: event.pointerId, y: event.clientY, dy: 0, lastY: event.clientY, lastAt: event.timeStamp, speed: 0, active: false };
  };
  const move = (event: PointerEvent) => {
    if (!pull || event.pointerId !== pull.id) return;
    const dy = event.clientY - pull.y;
    if (!pull.active) { if (Math.abs(dy) < 8) return; pull.active = true; element.setPointerCapture(pull.id); }
    const dt = Math.max(1, event.timeStamp - pull.lastAt);
    pull.speed = .6 * pull.speed + .4 * (event.clientY - pull.lastY) / dt * 1000;
    pull.lastY = event.clientY; pull.lastAt = event.timeStamp;
    pull.dy = dy > 0 ? dy : dy * .16;
    element.style.transform = "translateY(" + pull.dy + "px)";
  };
  const end = (event: PointerEvent) => {
    if (!pull || event.pointerId !== pull.id) return;
    const { dy, speed, active } = pull;
    pull = null;
    if (!active) return;
    swallow = true;
    element.style.transform = "";
    const from = { transform: "translateY(" + dy + "px)", opacity: 1 };
    const away = event.type === "pointerup" && (dy > 110 || dy > 24 && speed > 700);
    const calm = prefersReducedMotion();
    if (!away) { if (!calm) element.animate([from, { transform: "none", opacity: 1 }], { duration: motionDuration(260), easing: "cubic-bezier(.2,.8,.2,1)" }); return; }
    const leave = () => {
      element.style.visibility = "hidden"; element.dispatchEvent(new Event("cancel", { cancelable: true }));
      // A window that refuses to close, for example while it saves, comes back instead of blocking the page unseen.
      window.setTimeout(() => { element.style.visibility = ""; }, 400);
    };
    if (calm) { leave(); return; }
    void element.animate([from, { transform: "translateY(" + (dy + 160) + "px)", opacity: 0 }], { duration: motionDuration(150), easing: "ease-out" }).finished.then(leave, leave);
  };
  // Letting go after a pull also produces a click, which would count as a tap beside the window.
  const click = (event: Event) => { if (swallow) { swallow = false; event.stopPropagation(); event.preventDefault(); } };
  element.addEventListener("pointerdown", down); element.addEventListener("pointermove", move);
  element.addEventListener("pointerup", end); element.addEventListener("pointercancel", end); element.addEventListener("click", click, { capture: true });
  return () => {
    element.removeEventListener("pointerdown", down); element.removeEventListener("pointermove", move);
    element.removeEventListener("pointerup", end); element.removeEventListener("pointercancel", end); element.removeEventListener("click", click, { capture: true });
  };
}

/**
 * Safari on the iPhone paints the area of the clock in the colour of what touches the top edge, but skips the dimming layer
 * of a window: the page went dark and the strip above it stayed bright. A thin solid strip in the dimmed colour, above that
 * layer, gives Safari the right colour. It has to be higher than ten pixels to count (.edge-dim in globals.css).
 */
function dimEdge(element: HTMLDialogElement) {
  if (!matchMedia("(hover: none)").matches || element.querySelector(":scope > .edge-dim")) return;
  const strip = document.createElement("i");
  strip.className = "edge-dim";
  strip.setAttribute("popover", "manual");
  strip.setAttribute("aria-hidden", "true");
  element.appendChild(strip);
  try { strip.showPopover(); } catch { strip.remove(); }
}

/**
 * Opens a modal dialog the same way everywhere: it grows from the pressed point and, if it dims the page, the
 * browser bar dims with it. Returns the cleanup for when the dialog goes away.
 */
export function openDialog(element: HTMLDialogElement | null, { dim = true } = {}) {
  if (!element) return () => undefined;
  if (!element.open) element.showModal();
  growFromPress(element);
  if (dim) { dimThemeColor(true); dimEdge(element); }
  const release = element.classList.contains("sheet-dialog") ? pullToClose(element) : undefined;
  return () => { release?.(); if (dim) dimThemeColor(false); };
}
