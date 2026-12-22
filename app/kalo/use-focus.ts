"use client";

import { useEffect, useState } from "react";
import { advanceFocus, freshFocus, isFocus, pauseFocus, startFocus, type FocusState } from "../../lib/focus";
import { parseStored, readStored, useStored, writeStored } from "./storage";

const KEY = "kalo-focus";
const read = (value: string | null) => parseStored(value, isFocus) ?? freshFocus();
export const writeFocus = (state: FocusState) => writeStored(KEY, JSON.stringify(state));

/** The moment of the last tap on the timer; a clock that has rested since then must not show an older time. */
let toggledAt = 0;

/** Starts, pauses or resumes the timer. */
export function toggleFocus() {
  const state = read(readStored(KEY));
  const at = Date.now();
  toggledAt = at;
  writeFocus(state.end === null ? startFocus(state, at) : pauseFocus(state, at));
}

/** The timer and the current time. Only runs a clock while the timer runs. */
export function useFocus() {
  const state = read(useStored(KEY));
  const [now, setNow] = useState(() => Date.now());
  const running = state.end !== null;
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [running]);
  return { state, now: Math.max(now, toggledAt), running };
}

/** Moves the stored timer on. Reads storage again, so two components or tabs never count a phase twice. */
export function settleFocus(now: number) {
  const before = read(readStored(KEY));
  const after = advanceFocus(before, now);
  if (after === before) return null;
  writeFocus(after);
  return { before, after };
}
