"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Card, Deck } from "../../lib/learning";
import { PENALTY_MS, pickPairs, seconds, textSide, tilesFor, type Tile } from "../../lib/match";
import LearnScreen, { LearnPanel } from "./learn-screen";
import { finePointer, haptic, longestWord, motionDuration } from "./motion";
import { Mascot } from "./mascot";
import { play } from "./sound";
import { bestTime, saveBestTime } from "./match-best";

type Phase = "ready" | "count" | "play" | "done";
/** «3, 2, 1» as short as at the start of a race: enough to look up, too short to wait. */
const COUNT_MS = 380;
const clock = () => Date.now();

/** A word stays whole down to a readable size. A giant like «Gewährleistungsansprüche» breaks once at a syllable instead and stays large. */
function tileType(text: string) {
  const word = longestWord(text), giant = word > 18;
  return { "data-giant": giant || undefined, style: { "--side": textSide(text), "--word": giant ? Math.ceil(word * .65) : word } as CSSProperties };
}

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
  const [count, setCount] = useState(3);
  const missTimer = useRef(0);
  const endTimer = useRef(0);
  useEffect(() => { queueMicrotask(() => setBest(bestTime(deck.id))); }, [deck.id]);

  useEffect(() => {
    if (phase !== "play") return;
    const timer = window.setInterval(() => setElapsed(clock() - started), 100);
    return () => window.clearInterval(timer);
  }, [phase, started]);
  useEffect(() => () => { window.clearTimeout(missTimer.current); window.clearTimeout(endTimer.current); }, []);

  // The clock starts with the words, not with the button.
  useEffect(() => {
    if (phase !== "count") return;
    const timer = window.setTimeout(() => {
      if (count > 1) { setCount(count - 1); play("tick"); return; }
      setStarted(clock()); setElapsed(0); setPhase("play"); play("go");
    }, COUNT_MS);
    return () => window.clearTimeout(timer);
  }, [phase, count]);

  function begin() {
    setSelected(null); setMatched(new Set()); setHit([]); setMiss([]); setPenalty(0); setResult(null);
    setElapsed(0); setCount(3); setPhase("count"); play("tick");
  }

  function again() {
    setTiles(tilesFor(pickPairs(cards)));
    begin();
  }

  function finish(total: number) {
    const previous = bestTime(deck.id);
    const record = previous === null || total < previous;
    if (record) saveBestTime(deck.id, total);
    setBest(record ? total : previous);
    setResult({ ms: total, best: previous, record });
    play("goal");
    // The last pair disappears like every other one before the result comes.
    endTimer.current = window.setTimeout(() => setPhase("done"), motionDuration(480));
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

  const time = result ? result.ms : elapsed + penalty;
  const pairs = tiles.length / 2;

  const screen = { mode: "match", title: "Zuordnen", detail: deck.title, onBack };

  if (phase === "ready") return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={pairs < 2 ? onBack : begin}>{pairs < 2 ? "Zum Set" : "Spiel starten"}</button>}>
    <LearnPanel className="milestone" steady="ready">
      <Mascot scene={pairs < 2 ? "think" : "juggle"} size={96} />
      <h2>{pairs < 2 ? "Keine eindeutigen Paare" : "Finde die Paare"}</h2>
      <p>{pairs < 2 ? "Für dieses Spiel brauchst du mindestens zwei Paare mit unterschiedlichen Texten."
        : <>Tippe auf einen Begriff und dann auf seine Antwort. {pairs}{"\u00a0"}Paare, ein Fehler kostet eine Sekunde.</>}</p>
      {best !== null && <p className="match-best">Bestzeit {seconds(best)}</p>}
    </LearnPanel></LearnScreen>;

  if (phase === "done" && result) return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={again}>Nochmals</button>}
    more={<button className="text-button" onClick={onBack}>Zum Set</button>}>
    <LearnPanel className="milestone" steady="done" role="status">
      <Mascot scene={result.record ? "cheer" : "coffee"} size={96} />
      <h2>{result.record ? (result.best === null ? "Erste Bestzeit" : "Neue Bestzeit") : "Geschafft"}</h2>
      <p className="match-score">{seconds(result.ms)}</p>
      <p>{result.record && result.best !== null ? seconds(result.best - result.ms) + " schneller als bisher."
        : result.best !== null ? "Bestzeit " + seconds(result.best) + ". " + (penalty ? "Ohne Fehler wärst du bei " + seconds(result.ms - penalty) + "." : "")
        : penalty ? "Davon " + seconds(penalty) + " Strafzeit für " + (penalty === PENALTY_MS ? "einen Fehler." : penalty / PENALTY_MS + " Fehler.") : "Ohne einen Fehler."}</p>
    </LearnPanel></LearnScreen>;

  const counting = phase === "count";
  const long = tiles.some(tile => tile.text.split(/\s+/).some(word => word.length > 11));
  return <LearnScreen {...screen} dock={null}
    actions={<span className="learn-time" data-penalty={penalty > 0 || undefined} key={penalty} aria-label={"Zeit " + seconds(time)}>{seconds(time)}</span>}>
    <div className="match-grid" role="group" aria-label="Kacheln" data-count={tiles.length} data-long={long || undefined}>
      {tiles.map(tile => {
        const state = matched.has(tile.key) ? (hit.includes(tile.key) ? "hit" : "gone") : miss.includes(tile.key) ? "miss" : selected === tile.key ? "selected" : undefined;
        return <button key={tile.key} className="match-tile" data-state={state}
          disabled={counting || state === "gone" || state === "hit"} aria-pressed={state === "selected"} onClick={() => tap(tile)}>
          {/* The words come with the clock. Until then the tiles only show where they will be. */}
          <span {...tileType(tile.text)}>{counting ? "" : tile.text}</span>
        </button>;
      })}
      {counting && <strong className="match-count" key={count} role="status">{count}</strong>}
    </div></LearnScreen>;
}
