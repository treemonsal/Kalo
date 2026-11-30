"use client";

import { useEffect, useRef, useState } from "react";
import type { Card, Deck } from "../../lib/learning";
import { PENALTY_MS, pickPairs, seconds, tileSize, tilesFor, type Tile } from "../../lib/match";
import { Icon } from "./icons";
import { haptic } from "./motion";
import { play } from "./sound";
import { readStored, writeStored } from "./storage";

type Phase = "ready" | "play" | "done";
const clock = () => Date.now();
export const bestKey = (deckId: string) => "kalo-match-best:" + deckId;
export function bestTime(deckId: string) {
  const value = Number(readStored(bestKey(deckId)));
  return Number.isFinite(value) && value > 0 ? value : null;
}
export { seconds } from "../../lib/match";

type Props = { deck: Deck; cards: Card[]; onBack: () => void };

/** «Zuordnen»: a short timed game. It is practice for fun and does not change the learning schedule. */
export default function MatchView({ deck, cards, onBack }: Props) {
  // Dealt once per game: the parent re-renders while syncing, and the board must never reshuffle under the finger.
  const [tiles, setTiles] = useState<Tile[]>(() => tilesFor(pickPairs(cards)));
  const [phase, setPhase] = useState<Phase>("ready");
  const [selected, setSelected] = useState<string | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [hit, setHit] = useState<string[]>([]);
  const [miss, setMiss] = useState<string[]>([]);
  const [penalty, setPenalty] = useState(0);
  const [started, setStarted] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<{ ms: number; best: number | null; record: boolean } | null>(null);
  const [best, setBest] = useState<number | null>(null);
  const missTimer = useRef(0);
  useEffect(() => { queueMicrotask(() => setBest(bestTime(deck.id))); }, [deck.id]);

  useEffect(() => {
    if (phase !== "play") return;
    const timer = window.setInterval(() => setElapsed(clock() - started), 100);
    return () => window.clearInterval(timer);
  }, [phase, started]);
  useEffect(() => () => window.clearTimeout(missTimer.current), []);

  function begin() {
    setSelected(null); setMatched(new Set()); setHit([]); setMiss([]); setPenalty(0); setResult(null);
    setStarted(clock()); setElapsed(0); setPhase("play");
  }

  function again() {
    setTiles(tilesFor(pickPairs(cards)));
    begin();
  }

  function finish(total: number) {
    const previous = bestTime(deck.id);
    const record = previous === null || total < previous;
    if (record) writeStored(bestKey(deck.id), String(total));
    setBest(record ? total : previous);
    setResult({ ms: total, best: previous, record });
    setPhase("done");
    play("goal");
  }

  function tap(tile: Tile) {
    if (phase !== "play" || matched.has(tile.key) || miss.length) return;
    if (!selected) { setSelected(tile.key); return; }
    if (selected === tile.key) { setSelected(null); return; }
    const first = tiles.find(item => item.key === selected)!;
    setSelected(null);
    if (first.cardId === tile.cardId) {
      const pair = [first.key, tile.key];
      setHit(pair);
      haptic();
      const next = new Set(matched); pair.forEach(key => next.add(key));
      setMatched(next);
      if (next.size === tiles.length) finish(clock() - started + penalty);
      else play("correct");
    } else {
      setMiss([first.key, tile.key]);
      setPenalty(value => value + PENALTY_MS);
      play("wrong");
      missTimer.current = window.setTimeout(() => setMiss([]), 480);
    }
  }

  const time = phase === "done" && result ? result.ms : elapsed + penalty;
  const pairs = tiles.length / 2;

  return <section className="match" data-phase={phase}>
    <header className="study-top">
      <button className="icon-button" aria-label="Zurück zum Set" title="Zurück zum Set" onClick={onBack}><Icon kind="back" /></button>
      <div className="toolbar-title"><h1>Zuordnen</h1><span className="counter">{deck.title}</span></div>
      {phase === "play" && <span className="match-time" data-penalty={penalty > 0 || undefined} key={penalty} aria-label={"Zeit " + seconds(time)}>{seconds(time)}</span>}
    </header>

    {phase === "ready" && <div className="match-intro">
      <span className="match-mark" aria-hidden="true"><Icon kind="match" size="l" /></span>
      <h2>Finde die Paare</h2>
      <p>Tippe auf einen Begriff und dann auf seine Antwort. {pairs} Paare, ein Fehler kostet eine Sekunde.</p>
      {best !== null && <p className="match-best"><Icon kind="clock" size="s" /> Bestzeit {seconds(best)}</p>}
      <button className="button primary match-start" autoFocus onClick={begin} disabled={pairs < 2}>Spiel starten</button>
    </div>}

    {phase === "play" && <div className="match-grid" role="group" aria-label="Kacheln" data-count={tiles.length}>
      {tiles.map(tile => {
        const state = matched.has(tile.key) ? (hit.includes(tile.key) ? "hit" : "gone") : miss.includes(tile.key) ? "miss" : selected === tile.key ? "selected" : undefined;
        return <button key={tile.key} lang="de" className="match-tile" data-state={state} data-size={tileSize(tile.text)}
          disabled={state === "gone" || state === "hit"} aria-pressed={state === "selected"} onClick={() => tap(tile)}>
          <span>{tile.text}</span>
        </button>;
      })}
    </div>}

    {phase === "done" && result && <div className="match-done" role="status">
      <span className="match-mark done" aria-hidden="true"><Icon kind="check" size="l" /></span>
      <h2>{result.record ? (result.best === null ? "Erste Bestzeit" : "Neue Bestzeit") : "Geschafft"}</h2>
      <p className="match-score">{seconds(result.ms)}</p>
      <p className="muted">{result.record && result.best !== null ? seconds(result.best - result.ms) + " schneller als bisher."
        : result.best !== null ? "Bestzeit " + seconds(result.best) + ". " + (penalty ? "Ohne Fehler wärst du bei " + seconds(result.ms - penalty) + "." : "")
        : penalty ? "Davon " + seconds(penalty) + " Strafzeit für " + (penalty === PENALTY_MS ? "einen Fehler." : penalty / PENALTY_MS + " Fehler.") : "Ohne einen Fehler."}</p>
      <div className="actions">
        <button className="button primary" autoFocus onClick={again}><Icon kind="repeat" /> Nochmals</button>
        <button className="button" onClick={onBack}>Zum Set</button>
      </div>
    </div>}
  </section>;
}
