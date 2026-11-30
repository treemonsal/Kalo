"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { openDialog } from "./motion";
import { lockViewport } from "../../lib/viewport-lock";
import { dayOf, shuffle, type Deck, type Direction, type Workspace } from "../../lib/learning";
import { dayStats, goalOf, nextStep, type Step } from "../../lib/progress";
import { GoalBanner, NextStepActions, ResultDonut } from "./progress-ui";
import { play } from "./sound";
import { ErrorBanner, type Confirm, type Problem } from "./feedback";
import Flashcard, { type FlashcardHandle } from "./flashcard";
import { Icon, Key } from "./icons";
import type { CardsStart, LastActivity, PassSnapshot } from "./types";
import { readStored, writeStored } from "./storage";
import ProgressBeam from "./progress-beam";

export type UndoResult = "ok" | "conflict" | "offline";
type Swipe = { id: string; cardId: string; at: number; known: boolean };

type Props = {
  confirm: Confirm;
  deck: Deck; start: CardsStart; direction: Direction; workspace: Workspace; now: number; onStep: (step: Step) => void;
  onSort: (cardId: string, known: boolean, sortId: string) => Promise<boolean>;
  onUndo: (sortId: string) => Promise<UndoResult>;
  onProblem: (problem: Problem | null) => void;
  problem?: Problem | null;
  onBack: () => void; onHome: () => void;
  onBookmark: (activity: LastActivity) => void;
  /** Saves where this pass stands; immediate when leaving the card mode. */
  onProgress: (snapshot: PassSnapshot, immediate?: boolean) => void;
};

export default function CardViewer({ confirm, deck, start, direction, workspace, now, onStep, onSort, onUndo, onProblem, problem, onBack, onHome, onBookmark, onProgress }: Props) {
  const [order, setOrder] = useState(start.order);
  const [index, setIndex] = useState(start.index);
  const [flipped, setFlipped] = useState(start.flipped);
  const [sorted, setSorted] = useState(false);
  const [last, setLast] = useState<Swipe | null>(null);
  const [entry, setEntry] = useState<{ key: string; from: -1 | 1 } | null>(null);
  // The very first card mode shows the swipe once with a short nudge to each side; after that never again.
  const [demo] = useState(() => readStored("kalo-swipe-demo") !== "done");
  useEffect(() => { if (demo) writeStored("kalo-swipe-demo", "done"); }, [demo]);
  const [pass, setPass] = useState<Record<string, boolean>>(start.pass);
  const [announce, setAnnounce] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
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
    setLast(null);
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
    setLast(null);
    setPass({});
    setEntry(null);
  }

  // Optimistic: the next card is already there, the rating is saved in order in the background.
  function sort(rating: boolean) {
    if (!card) return;
    const swipe: Swipe = { id: crypto.randomUUID(), cardId: card.id, at: position, known: rating };
    setLast(swipe);
    setPass(current => ({ ...current, [card.id]: rating }));
    setEntry(null);
    setFlipped(false);
    if (position + 1 < visible.length) setIndex(position + 1);
    else setSorted(true);
    setAnnounce(rating ? "Kann ich" : "Noch nicht");
    play("swipe");
    void onSort(card.id, rating, swipe.id).then(saved => {
      if (saved) return;
      setLast(current => current?.id === swipe.id ? null : current);
      setPass(current => { const copy = { ...current }; delete copy[swipe.cardId]; return copy; });
      setIndex(current => Math.min(current, swipe.at));
      setSorted(false);
      setFlipped(false);
      onProblem({ message: "Die Bewertung wurde nicht gespeichert. Die Karte ist wieder da. Bewerte sie nochmals, sobald die Verbindung steht." });
    });
  }

  function undo(swipe = last) {
    if (!swipe) return;
    setLast(null);
    setPass(current => { const copy = { ...current }; delete copy[swipe.cardId]; return copy; });
    setSorted(false);
    setIndex(swipe.at);
    setFlipped(false);
    setEntry({ key: swipe.cardId, from: swipe.known ? 1 : -1 });
    setAnnounce("Bewertung zurückgenommen");
    onProblem(null);
    void onUndo(swipe.id).then(result => {
      if (result === "ok") return;
      // The rating is still stored, so the view moves past the card again.
      setPass(current => ({ ...current, [swipe.cardId]: swipe.known }));
      setIndex(current => current === swipe.at ? swipe.at + 1 : current);
      if (swipe.at + 1 >= visible.length) setSorted(true);
      setEntry(null);
      if (result === "offline") {
        setLast(swipe);
        onProblem({ message: "Rückgängig hat nicht geklappt, weil die Verbindung fehlt. Die Bewertung ist noch gespeichert.", action: { label: "Erneut versuchen", run: () => undo(swipe) } });
      } else onProblem({ message: "Diese Bewertung lässt sich nicht mehr zurücknehmen. Sie bleibt gespeichert." });
    });
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      // Native modals make the background inert for pointer input; shortcuts must follow that rule too.
      if ([...document.querySelectorAll("dialog[open]")].some(element => element !== dialog.current)) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key.toLowerCase() === "z" && (event.metaKey || event.ctrlKey || !event.altKey)) { event.preventDefault(); undo(); return; }
      if (event.altKey || event.ctrlKey || event.metaKey || sorted) return;
      const onControl = target && ["BUTTON", "A"].includes(target.tagName) && !target.classList.contains("flashcard");
      if (event.code === "Space" && !onControl) { event.preventDefault(); setFlipped(value => !value); }
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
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

  const undoButton = last && <button className="text-button" onClick={() => undo()}><Icon kind="undo" /> Rückgängig <Key>Z</Key></button>;
  const content = !card && !sorted
    ? <section className="panel flow"><h1>Karte nicht verfügbar</h1><p>Diese Karte wurde inzwischen gelöscht.</p><button className="button" onClick={leave}>Zum Set</button></section>
    : <section className="card-viewer">
    <header className="card-toolbar">
      <button className="icon-button" aria-label="Zurück zum Set" title="Zurück zum Set" onClick={leave}><Icon kind="back" /></button>
      {/* Same layout as every learning mode: mode and set on top, bar and counter below. */}
      <div className="toolbar-title"><h1>Karten</h1><span className="counter">{deck.title}</span></div>
      <button className="icon-button" aria-label="Von vorne beginnen" title="Von vorne" disabled={sorted || position === 0} onClick={async () => {
        if (await confirm({ title: "Von vorne beginnen?", message: "Der Durchgang startet wieder bei Karte 1. Deine Bewertungen bleiben gespeichert.", confirm: "Von vorne" })) startOver();
      }}><Icon kind="repeat" /></button>
      <button className="icon-button" aria-label="Karten mischen und neu beginnen" title="Mischen" onClick={async () => {
        if (position === 0 || await confirm({ title: "Mischen und neu beginnen?", message: "Der Durchgang startet gemischt wieder bei Karte 1.", confirm: "Mischen" })) restart(visible);
      }}><Icon kind="shuffle" /></button>
    </header>
    {problem && <ErrorBanner problem={problem} onDismiss={() => onProblem(null)} />}
    <div className="study-progress">
      <ProgressBeam progress={completed / Math.max(1, visible.length)}
        colors={visible.slice(0, completed).map(id => pass[id] === false ? "var(--again-ink)" : "var(--known-ink)")} />
      <span>{sorted ? visible.length : position + 1} von {visible.length}</span>
    </div>
    <span className="sr-only" role="status">{announce}</span>
    {/* Left and right like the swipe: what goes left is counted on the left. The number bumps on every rating. */}
    {!sorted && card && <div className="sort-counts">
      <span className="sort-count again" key={"a" + later.length} data-bump={later.length > 0 || undefined} aria-label={later.length + " noch nicht"}><b>{later.length}</b></span>
      <span className="sort-count known" key={"k" + known} data-bump={known > 0 || undefined} aria-label={known + " kann ich"}><b>{known}</b></span>
    </div>}

    {sorted || !card ? <section className="panel finish">
      <h2>{later.length ? "Set durchgesehen" : "Alles gewusst"}</h2>
      <ResultDonut known={known} later={later.length} total={visible.length} />
      <GoalBanner workspace={workspace} now={now} />
      <div className="actions">
        {later.length > 0 ? <button className="button primary" autoFocus onClick={() => restart(later)}><Icon kind="repeat" /> {later.length === 1 ? "Eine Karte" : later.length + " Karten"} nochmals</button>
          : <NextStepActions step={nextStep(workspace, now, deck.id)} goalReached={dayStats(workspace, dayOf(now)).points >= goalOf(workspace)} onStep={onStep} onDone={onHome} />}
        <button className="button" onClick={onHome}>Zu Home</button>
        <button className="button" onClick={() => restart(visible)}><Icon kind="shuffle" /> Neu mischen</button>
        {undoButton}
      </div>
    </section> : <>
      <Flashcard ref={flashcard} entry={entry} flipped={flipped}
        card={{ key: card.id, question: card[direction], answer: card[other], examples: card.examples }}
        next={nextCard && { key: nextCard.id, question: nextCard[direction], answer: nextCard[other] }}
        hint={position === 0 && !last} demo={demo && position === 0 && !last} onFlip={() => setFlipped(value => !value)} onSwipe={sort} />
      {/* No explanation line: the one-time swipe demo shows the gesture, the large buttons name it. */}
      <div className="swipe-status"><span />{undoButton}</div>
      <div className="swipe-actions">
        <button className="button rate-again" onClick={() => flashcard.current?.fling(false)}><Icon kind="repeat" /> Noch nicht <Key>1</Key></button>
        <button className="button rate-known" onClick={() => flashcard.current?.fling(true)}><Icon kind="check" /> Kann ich <Key>2</Key></button>
      </div>
      <div className="card-controls">
        <button className="icon-button" disabled={position === 0} aria-label="Vorherige Karte" title="Vorherige Karte" onClick={() => step(-1)}><Icon kind="chevronLeft" /></button>
        <span />
        <button className="icon-button" disabled={position === visible.length - 1} aria-label="Nächste Karte ohne Bewertung" title="Nächste Karte" onClick={() => step(1)}><Icon kind="chevronRight" /></button>
      </div>
    </>}
  </section>;

  return <dialog className="focus-dialog" ref={dialog} aria-label={deck.title + " im Vollbild"} onClose={leave}
    onCancel={event => { event.preventDefault(); leave(); }}>{content}</dialog>;
}
