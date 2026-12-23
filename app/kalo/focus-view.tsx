"use client";

import { useState } from "react";
import { clock, doneToday, elapsed, FOCUS_LENGTHS, remaining, resetFocus, stopsFreely } from "../../lib/focus";
import type { Deck } from "../../lib/learning";
import { focusScene, growthOf } from "../../lib/mascot";
import { useScreenAwake } from "./device";
import FocusGate from "./focus-gate";
import { FOCUS_SOUND_KEY, setSoundscape, soundscapeOf, type Soundscape } from "./focus-sound";
import { Mascot } from "./mascot";
import { plural } from "../../lib/plural";
import { haptic } from "./motion";
import { useStored, writeStored } from "./storage";
import { toggleFocus, useFocus, writeFocus } from "./use-focus";

/** «Starten» turns into «Jetzt lernen» under the finger; a double tap must not count for both. */
const SETTLE_MS = 600;

const sounds: [Soundscape, string][] = [["off", "Still"], ["rain", "Regen"], ["music", "Musik"]];

/** A quiet place to learn: one timer, Kalo working along, and sound that keeps playing while you learn. */
export default function FocusView({ decks, onLearn }: { decks: readonly Deck[]; onLearn?: () => void }) {
  const { state, now, running } = useFocus();
  const sound = soundscapeOf(useStored(FOCUS_SOUND_KEY));
  const left = remaining(state, now);
  const untouched = !running && state.phase === "focus" && left === state.minutes * 60_000;
  const done = doneToday(state, now);
  /** A focus phase that was just given up. Forgotten as soon as the next one starts or the page is left. */
  const [quit, setQuit] = useState(false);
  const [gate, setGate] = useState(false);
  const free = stopsFreely(state, now);
  useScreenAwake(running);

  function toggle() {
    haptic();
    setQuit(false);
    setGate(false);
    toggleFocus();
    setSoundscape(running ? "off" : sound);
  }
  function stop() {
    setQuit(!free);
    setSoundscape("off");
    writeFocus(resetFocus(state));
  }
  function choose(next: Soundscape) {
    writeStored(FOCUS_SOUND_KEY, next);
    if (running) setSoundscape(next);
  }

  function learn() { if (elapsed(state, Date.now()) > SETTLE_MS) onLearn?.(); }

  // Checked against the running phase, so a gate left open never stops the break that began meanwhile.
  if (gate && running && state.phase === "focus") return <FocusGate minutes={Math.floor(elapsed(state, now) / 60_000)} decks={decks} onStay={() => setGate(false)} onStop={toggle} />;
  return <section className="focus-view" aria-labelledby="focus-title">
    <h1 id="focus-title" className="sr-only">Fokus</h1>
    <div className="focus-kalo"><Mascot scene={quit && untouched ? "sad" : focusScene(state, left, sound)} growth={state.phase === "break" ? 3 : growthOf(state.minutes * 60_000 - left, state.minutes * 60_000)} size={184} /></div>
    <p className="focus-clock" role="timer" aria-label={(state.phase === "break" ? "Pause, " : "Fokus, ") + clock(left) + " übrig"}>{clock(left)}</p>
    <p className="focus-state">{state.phase === "break" ? "Pause" : running ? "Fokus" : untouched ? (quit ? "Beim nächsten Mal klappts" : done ? "Heute " + plural(done, "Minute", "Minuten") : "Kalo lernt mit") : "Kalo wartet auf dich"}</p>
    {/* Both rows keep their place, so the main button never moves under the thumb. */}
    <div className="focus-actions">
      {!running ? <button className="button primary" onClick={toggle}>{untouched ? "Starten" : "Weiter"}</button>
        : state.phase === "break" ? <button className="button primary" onClick={stop}>Pause beenden</button>
          : onLearn ? <button className="button primary" onClick={learn}>Jetzt lernen</button> : <span className="focus-gap" />}
      <div className="focus-second">{untouched
        ? <fieldset className="appearance"><legend className="sr-only">Dauer in Minuten</legend>{FOCUS_LENGTHS.map(value =>
          <label key={value}><input type="radio" name="focus-length" checked={state.minutes === value} onChange={() => writeFocus(resetFocus(state, value))} /><span>{value} min</span></label>)}</fieldset>
        : !running ? <button className="text-button" onClick={stop}>{state.phase === "break" ? "Pause beenden" : "Beenden"}</button>
          : state.phase === "focus" && <button className="text-button" onClick={free ? stop : () => setGate(true)}>{free ? "Abbrechen" : "Anhalten"}</button>}</div>
    </div>
    <fieldset className="appearance focus-sound"><legend className="sr-only">Klang</legend>{sounds.map(([value, label]) =>
      <label key={value}><input type="radio" name="focus-sound" checked={sound === value} onChange={() => choose(value)} /><span>{label}</span></label>)}</fieldset>
  </section>;
}
