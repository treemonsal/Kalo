"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { openDialog } from "./motion";
import { lockViewport } from "../../lib/viewport-lock";
import { shuffle, type Deck, type Direction, type Workspace } from "../../lib/learning";
import { nextStep, type Step } from "../../lib/progress";
import { Dock, GoalBanner, ResultDonut, nextDock } from "./progress-ui";
import { play } from "./sound";
import { ErrorBanner, type Confirm, type Problem } from "./feedback";
import Flashcard, { type FlashcardHandle } from "./flashcard";
import { Icon, Key } from "./icons";
import type { CardsStart, LastActivity, PassSnapshot } from "./types";
import { readStored, writeStored } from "./storage";
import ProgressLine from "./progress-beam";

export type UndoResult = "ok" | "conflict" | "offline";
type Swipe = { id: string; cardId: string; at: number; known: boolean; prior?: boolean };

type Props = {
  confirm: Confirm;
  deck: Deck; start: CardsStart; direction: Direction; workspace: Workspace; now: number; onStep: (step: Step) => void;
  onStar: (cardId: string, starred: boolean) => Promise<boolean>;
  onSort: (cardId: string, known: boolean, sortId: string, previousSortId?: string) => Promise<boolean>;
  onUndo: (sortId: string) => Promise<UndoResult>;
  onProblem: (problem: Problem | null) => void;
  problem?: Problem | null;
  onBack: () => void; onHome: () => void;
  /** Asks first, then every card of the set is new again. */
  onReset: () => void;
  onBookmark: (activity: LastActivity | null) => void;
  /** Saves where this pass stands; immediate when leaving the card mode. */
  onProgress: (snapshot: PassSnapshot, immediate?: boolean) => void;
};

export default function CardViewer({ confirm, deck, start, direction, workspace, now, onStep, onStar, onSort, onUndo, onProblem, problem, onBack, onHome, onReset, onBookmark, onProgress }: Props) {
  // A preview can start in the middle. Keep the chosen card first, then visit every unrated card.
  const [order, setOrder] = useState(() => [
    ...start.order.slice(0, start.index).filter(id => id in start.pass),
    ...start.order.slice(start.index),
    ...start.order.slice(0, start.index).filter(id => !(id in start.pass)),
  ]);
  const [index, setIndex] = useState(() => Math.max(0, order.indexOf(start.order[start.index])));
  const [flipped, setFlipped] = useState(start.flipped);
  const [sorted, setSorted] = useState(false);
  const [history, setHistory] = useState<Swipe[]>([]);
  const last = history.at(-1);
  const undoing = useRef(false);
  const [entry, setEntry] = useState<{ key: string; from: -1 | 1 } | null>(null);
  // The very first card mode shows the swipe once with a short nudge to each side; after that never again.
  const [demo] = useState(() => readStored("kalo-swipe-demo") !== "done");
  useEffect(() => { if (demo) writeStored("kalo-swipe-demo", "done"); }, [demo]);
  const [pass, setPass] = useState<Record<string, boolean>>(start.pass);
  const [announce, setAnnounce] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const marking = useRef(false);
  const leaving = useRef(false);
  const flashcard = useRef<FlashcardHandle>(null);

  const visible = order.filter(id => deck.cards.some(card => card.id === id));
  const position = Math.min(index, Math.max(0, visible.length - 1));
  const card = deck.cards.find(item => item.id === visible[position]);
  const nextCard = deck.cards.find(item => item.id === visible[position + 1]);
  const other = direction === "front" ? "back" : "front";
  const known = Object.values(pass).filter(Boolean).length;
  const later = Object.keys(pass).filter(id => !pass[id]);
  const completed = sorted ? visible.length : position;

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const unlock = lockViewport();
    // The card mode grows out of the tile or button that opened it; it fills the screen, so nothing is dimmed.
    const close = openDialog(element, { dim: false });
    // Without this the browser focuses «back», and the space bar leaves instead of turning the card.
    element?.focus({ preventScroll: true });
    return () => { close(); unlock(); };
  }, []);

  useEffect(() => {
    if (card && !sorted) onBookmark({ mode: "cards", deckId: deck.id, cardId: card.id, order: visible, direction, flipped });
  // The bookmark follows the visible card only.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, deck.id, direction, flipped, sorted, order]);

  // The pass is stored on the server, so leaving the set, reloading or switching devices continues here.
  const snapshot = useRef<PassSnapshot | null>(null);
  useEffect(() => {
    snapshot.current = { order: visible, index: position, pass, done: sorted };
    onProgress(snapshot.current);
  // Saved whenever the place in the pass changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, position, pass, sorted]);
  // Leaving the card mode saves at once. The latest callback sits in a ref, so this runs only on unmount.
  const progress = useRef(onProgress);
  useEffect(() => { progress.current = onProgress; });
  useEffect(() => () => { if (snapshot.current) progress.current(snapshot.current, true); }, []);

  function startOver() {
    setIndex(0);
    setSorted(false);
    setFlipped(false);
    setHistory([]);
    setPass({});
    setEntry(null);
  }

  function step(amount: number) {
    const target = Math.max(0, Math.min(visible.length - 1, position + amount));
    if (target === position) return;
    setIndex(target);
    setFlipped(false);
    // The arrows move through the stack like a swipe: the next card slides in from the right, the previous from the left.
    setEntry({ key: visible[target], from: amount > 0 ? 1 : -1 });
  }

  function restart(ids: string[]) {
    setOrder(shuffle(ids));
    setIndex(0);
    setSorted(false);
    setFlipped(false);
    setHistory([]);
    setPass({});
    setEntry(null);
  }

  async function toggleStar() {
    if (!card || undoing.current || marking.current || dialog.current?.querySelector('.card-stage[data-mode="toss"]')) return;
    marking.current = true;
    try {
      if (!await onStar(card.id, !card.starred)) return;
      setAnnounce(card.starred ? "Markierung entfernt" : "Karte markiert");
      if (start.filter !== "starred" || !card.starred) return;
      const remaining = visible.filter(id => id !== card.id);
      setOrder(remaining);
      setHistory(current => current.map(item => ({ ...item, at: remaining.indexOf(item.cardId) })));
      setPass(current => { const copy = { ...current }; delete copy[card.id]; return copy; });
      setFlipped(false);
      setEntry(null);
      if (position >= remaining.length) {
        onBookmark(null);
        setSorted(true);
      }
    } finally {
      marking.current = false;
    }
  }

  // Optimistic: the next card is already there, the rating is saved in order in the background.
  function sort(rating: boolean) {
    if (!card || undoing.current || marking.current) return;
    const swipe: Swipe = { id: crypto.randomUUID(), cardId: card.id, at: position, known: rating, prior: pass[card.id] };
    setHistory(current => [...current.slice(-399), swipe]);
    setPass(current => ({ ...current, [card.id]: rating }));
    setEntry(null);
    setFlipped(false);
    if (position + 1 < visible.length) setIndex(position + 1);
    else setSorted(true);
    setAnnounce(rating ? "Kann ich" : "Noch nicht");
    play("swipe");
    void onSort(card.id, rating, swipe.id, last?.id).then(saved => {
      if (saved) return;
      setHistory(current => current.filter(item => item.id !== swipe.id));
      restorePass(swipe);
      setIndex(current => Math.min(current, swipe.at));
      setSorted(false);
      setFlipped(false);
      onProblem({ message: "Die Bewertung wurde nicht gespeichert. Die Karte ist wieder da. Bewerte sie nochmals, sobald die Verbindung steht." });
    });
  }

  function restorePass(swipe: Swipe) {
    setPass(current => {
      const copy = { ...current };
      if (swipe.prior === undefined) delete copy[swipe.cardId];
      else copy[swipe.cardId] = swipe.prior;
      return copy;
    });
  }

  async function undo() {
    if (!last || marking.current || undoing.current || leaving.current) return;
    // Wait only for the local journal, never for the network. A rejected undo leaves the card in place.
    undoing.current = true;
    try {
      const result = await onUndo(last.id);
      if (result !== "ok") {
        if (result === "conflict") setHistory([]);
        onProblem({ message: result === "conflict"
          ? "Diese Bewertung lässt sich nicht mehr zurücknehmen. Sie bleibt gespeichert."
          : "Rückgängig konnte nicht gespeichert werden. Versuche es nochmals." });
        return;
      }
      setHistory(current => current.slice(0, -1));
      restorePass(last);
      setSorted(false);
      if (last.at < 0) { setIndex(0); return; }
      setIndex(last.at);
      setFlipped(false);
      setEntry({ key: last.cardId, from: last.known ? 1 : -1 });
      setAnnounce("Bewertung zurückgenommen");
      onProblem(null);
    } finally {
      undoing.current = false;
    }
  }

  // Renewed together with the picture, not after it: a key pressed right after a rating would otherwise take back the one before.
  useLayoutEffect(() => {
    const key = (event: KeyboardEvent) => {
      // Native modals make the background inert for pointer input; shortcuts must follow that rule too.
      if ([...document.querySelectorAll("dialog[open]")].some(element => element !== dialog.current)) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key.toLowerCase() === "z" && (event.metaKey || event.ctrlKey || !event.altKey)) { event.preventDefault(); undo(); return; }
      if (event.altKey || event.ctrlKey || event.metaKey || sorted) return;
      const onControl = target && ["BUTTON", "A"].includes(target.tagName) && !target.classList.contains("flashcard");
      if (event.code === "Space" && !onControl) { event.preventDefault(); setFlipped(value => !value); }
      if (event.repeat || event.defaultPrevented || target?.isContentEditable || marking.current || undoing.current) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const right = event.key === "ArrowRight";
        if (event.shiftKey) step(right ? 1 : -1);
        else flashcard.current?.fling(right);
      }
      if (event.key === "1") flashcard.current?.fling(false);
      if (event.key === "2") flashcard.current?.fling(true);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  function leave() {
    if (leaving.current) return;
    leaving.current = true;
    onBack();
  }

  const content = !card && start.filter === "starred"
    ? <section className="panel flow"><h1>Keine markierten Karten mehr</h1><button className="button" onClick={leave}>Zum Set</button></section>
    : !card && !sorted
    ? <section className="panel flow"><h1>Karte nicht verfügbar</h1><p>Diese Karte wurde inzwischen gelöscht.</p><button className="button" onClick={leave}>Zum Set</button></section>
    : <section className="card-viewer">
    <header className="card-toolbar">
      <button className="icon-button" aria-label="Zurück zum Set" title="Zurück zum Set" onClick={leave}><Icon kind="back" /></button>
      {/* Same layout as every learning mode: mode and set on top, bar and counter below. */}
      <div className="toolbar-title"><h1>Karten</h1><span className="counter card-meta"><span className="counter-set">{deck.title}</span> <span className="card-position">{sorted ? visible.length : position + 1} von {visible.length}</span></span></div>
      {!sorted && card && <button className="icon-button card-star" aria-pressed={card.starred}
          aria-label={card.starred ? "Markierung entfernen" : "Karte markieren"}
          title={card.starred ? "Markierung entfernen" : "Karte markieren"}
          onClick={() => void toggleStar()}><Icon kind="star" filled={card.starred} /></button>}
      {/* At the result the last rating can still be taken back, where «Von vorne» would do nothing. */}
      {sorted && last ? <button className="icon-button" aria-label="Rückgängig" title="Rückgängig (Z)" onClick={() => undo()}><Icon kind="undo" /></button> :
      <button className="icon-button" aria-label="Von vorne beginnen" title="Von vorne" disabled={sorted || position === 0} onClick={async () => {
        if (await confirm({ title: "Von vorne beginnen?", message: "Der Durchgang startet wieder bei Karte 1. Deine Bewertungen bleiben gespeichert.", confirm: "Von vorne" })) startOver();
      }}><Icon kind="restart" /></button>}
      <button className="icon-button" aria-label="Karten mischen und neu beginnen" title="Mischen" onClick={async () => {
        if (position === 0 || await confirm({ title: "Mischen und neu beginnen?", message: "Der Durchgang startet gemischt wieder bei Karte 1.", confirm: "Mischen" })) restart(visible);
      }}><Icon kind="shuffle" /></button>
    </header>
    {problem && <ErrorBanner problem={problem} onDismiss={() => onProblem(null)} />}
    <div className="study-progress">
      <ProgressLine progress={completed / Math.max(1, visible.length)} />
      {/* In the text colour like everything else. Only the number that was just swiped lights up for a moment. */}
      <div className="sort-counts">
        <span className="sort-count" key={"a" + (last && !last.known ? last.id : "")} data-flash={last && !last.known ? "again" : undefined} role="img" aria-label={later.length + " noch nicht"}><Icon kind="repeat" size="s" /><b>{later.length}</b></span>
        <span className="sort-count" key={"k" + (last?.known ? last.id : "")} data-flash={last?.known ? "known" : undefined} role="img" aria-label={known + " kann ich"}><Icon kind="check" size="s" /><b>{known}</b></span>
      </div>
    </div>
    <span className="sr-only" role="status">{announce}</span>

    {sorted || !card ? <section className="panel finish stage">
      <div className="milestone-body">
        <h2>{known === visible.length ? "Alles gewusst" : "Set durchgesehen"}</h2>
        <ResultDonut known={known} later={later.length} total={visible.length} />
        <GoalBanner workspace={workspace} now={now} />
      </div>
      {/* The next step on top, a completely fresh start below. Undo, shuffle and the way back stay in the top bar. */}
      {later.length > 0
        ? <Dock main={<button className="button primary" autoFocus onClick={() => restart(later)}>{later.length === 1 ? "Eine Karte" : later.length + " Karten"} nochmals</button>}
            more={<button className="text-button" onClick={onReset}>Set neu starten</button>} />
        : <Dock main={nextDock(nextStep(workspace, now, deck.id), deck.id, onStep, onHome).main} more={<button className="text-button" onClick={onReset}>Set neu starten</button>} />}
    </section> : <>
      <Flashcard ref={flashcard} entry={entry} flipped={flipped}
        card={{ key: card.id, question: card[direction], answer: card[other], examples: card.examples, questionSide: direction, answerSide: other }}
        next={nextCard && { key: nextCard.id, question: nextCard[direction], answer: nextCard[other] }}
        hint={position === 0 && !last} demo={demo && position === 0 && !last} onFlip={() => setFlipped(value => !value)} onSwipe={sort} />
      {/* One row under the card, at the thumb: take back on the left, the two ratings in the middle, skip on the right. */}
      <div className="card-dock">
        <button className="icon-button" disabled={!last} aria-label="Rückgängig" title="Rückgängig (Z)" onClick={() => undo()}><Icon kind="undo" /></button>
        <button className="button rate-again" onClick={() => flashcard.current?.fling(false)}><Icon kind="repeat" /> Noch nicht <Key>1</Key></button>
        <button className="button rate-known" onClick={() => flashcard.current?.fling(true)}><Icon kind="check" /> Kann ich <Key>2</Key></button>
        <button className="icon-button" disabled={position === visible.length - 1} aria-label="Weiter ohne Bewertung" title="Weiter ohne Bewertung" onClick={() => step(1)}><Icon kind="chevronRight" /></button>
      </div>
    </>}
  </section>;

  return <dialog className="focus-dialog" ref={dialog} tabIndex={-1} aria-label={deck.title + " im Vollbild"} onClose={leave}
    onCancel={event => { event.preventDefault(); leave(); }}>{content}</dialog>;
}
