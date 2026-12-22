import { dayOf } from "./learning.ts";

/** A focus timer that survives leaving the view or closing the app: only the end time counts, nothing ticks in storage. */
export type FocusState = {
  phase: "focus" | "break"; minutes: number;
  /** Time left while paused. */
  left: number;
  /** When the phase ends, null while paused. */
  end: number | null;
  /** Finished focus minutes of one day, on this device only. */
  day: string; done: number;
};
export const FOCUS_LENGTHS = [15, 25, 45] as const;
const MINUTE = 60_000;
export const breakMinutes = (minutes: number) => minutes >= 45 ? 10 : 5;

export const freshFocus = (minutes = 25): FocusState => ({ phase: "focus", minutes, left: minutes * MINUTE, end: null, day: "", done: 0 });

export function isFocus(value: unknown): value is FocusState {
  const item = value as FocusState | null;
  return Boolean(item) && (item!.phase === "focus" || item!.phase === "break") && Number.isFinite(item!.minutes) && item!.minutes > 0 && Number.isFinite(item!.left)
    && (item!.end === null || Number.isFinite(item!.end)) && typeof item!.day === "string" && Number.isFinite(item!.done);
}

export const remaining = (state: FocusState, now: number) => Math.max(0, state.end === null ? state.left : state.end - now);
export const startFocus = (state: FocusState, now: number): FocusState => state.end === null ? { ...state, end: now + state.left } : state;
export const pauseFocus = (state: FocusState, now: number): FocusState => state.end === null ? state : { ...state, left: remaining(state, now), end: null };
/** Back to a full focus phase; the minutes already finished today stay. */
export const resetFocus = (state: FocusState, minutes = state.minutes): FocusState => ({ ...freshFocus(minutes), day: state.day, done: state.done });
/** Whoever hits «Starten» by mistake gets out again right away; after that stopping takes a breath and a hurdle. */
export const GRACE_MS = 10_000;
export const phaseLength = (state: FocusState) => (state.phase === "break" ? breakMinutes(state.minutes) : state.minutes) * MINUTE;
export const elapsed = (state: FocusState, now: number) => Math.max(0, phaseLength(state) - remaining(state, now));
export const stopsFreely = (state: FocusState, now: number) => state.phase === "break" || elapsed(state, now) < GRACE_MS;
export const doneToday = (state: FocusState, now: number) => state.day === dayOf(now) ? state.done : 0;

/** Moves on once a phase is over: focus leads into the break, the break back to a ready timer. Unchanged state is returned as is. */
export function advanceFocus(state: FocusState, now: number): FocusState {
  if (state.end === null || now < state.end) return state;
  if (state.phase === "break") return resetFocus(state);
  const day = dayOf(state.end);
  const next: FocusState = { ...state, phase: "break", end: state.end + breakMinutes(state.minutes) * MINUTE, left: breakMinutes(state.minutes) * MINUTE,
    day, done: (state.day === day ? state.done : 0) + state.minutes };
  // The app was closed for longer than the break.
  return advanceFocus(next, now);
}

/** 24:59, rounded up, so a fresh timer shows its full length and 0:00 only appears at the end. */
export function clock(left: number) {
  const seconds = Math.ceil(left / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
