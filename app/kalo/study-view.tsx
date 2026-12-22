"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { LEARN_UNIT, MAX_LEARN_ROUNDS, accepts, closestAnswer, continuationDigest, learnable, previewIntervals, question, secure, sessionDecks, type Workspace } from "../../lib/learning";
import { nextStep, type Step } from "../../lib/progress";
import { canon, spelling } from "../../lib/spelling";
import LearnScreen, { LearnPanel } from "./learn-screen";
import { GoalBanner, nextDock } from "./progress-ui";
import { play } from "./sound";
import type { Scene } from "../../lib/mascot";
import { AnswerField, Choices } from "./answers";
import { Icon, Key } from "./icons";
import { Mascot } from "./mascot";
import ExamplesButton from "./examples-button";
import { clozeFrom, exampleLines } from "../../lib/examples";
import { finePointer, fitText, motionDuration, prefersReducedMotion } from "./motion";
import { type Mutate } from "./types";
import { parseStored, readStored, writeStored } from "./storage";
import ProgressLine from "./progress-beam";

type Session = NonNullable<Workspace["session"]>;
type Question = NonNullable<ReturnType<typeof question>>;
/** The visible result of an answer. It appears at once and stays until "Weiter", even after the session moved on. */
type Result = { q: Question; correction?: string; submitted: string; correct: boolean; from: string; to: string | null };

const modeTitle = { learn: "Lernen", cram: "Pauken", review: "Wiederholen" };
// One vocabulary everywhere: «Noch nicht» (orange) and «Kann ich» (green); the review adds two steps in between.
const grades = ["Noch nicht", "Schwer", "Gut", "Einfach"] as const;
/** Pause before a correct answer moves on by itself: long enough to see it, short enough to keep the flow. */
export const AUTO_ADVANCE_MS = 1100;
/** A forgiven slip needs a second look at the right spelling. */
const SPELLING_MS = 2400;
const slipped = (off: number) => off > 0 && off < Infinity;

export function positionOf(session: Session | null | undefined) {
  return session ? [session.id, session.round, session.cursor].join(":") : "";
}

function typing(event: KeyboardEvent) {
  return event.altKey || event.ctrlKey || event.metaKey || (event.target instanceof HTMLElement &&
    ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName));
}

function useKeys(active: boolean, handler: (key: string) => boolean) {
  // Renewed together with the picture, not after it, so a key always answers the question that is visible.
  useLayoutEffect(() => {
    if (!active) return;
    const listener = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (!typing(event) && handler(event.key)) event.preventDefault();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  });
}

/** Recognised in a choice, recalled once, or learned (recalled twice). */
function level(tally: Session["tally"][string] | undefined) {
  if (!tally) return 0;
  if (tally.streak >= 2) return 3;
  if (tally.streak === 1) return 2;
  return tally.seen && !tally.missed ? 1 : 0;
}

/** Every card has three steps (recognised, written once, written twice). */
export function unitProgress(session: Session) {
  return session.initial.reduce((sum, id) => sum + level(session.tally[id]), 0) / Math.max(1, session.initial.length * 3);
}

type Props = {
  workspace: Workspace; session: Session; busy: boolean; mutate: Mutate; now: number;
  draftKey: string;
  onBack: () => void; onStart: (mode: "learn" | "cram", filter?: "mistakes") => void;
  onStep: (step: Step) => void; onHome: () => void;
};

export default function StudyView({ workspace, session, busy, mutate, now, draftKey, onBack, onStart, onStep, onHome }: Props) {
  const [result, setResult] = useState<Result | null>(null);
  const [openedRound, setOpenedRound] = useState("");
  // Reset only the visible line on entry; inherited stages still guide learning and scheduling.
  const [startProgress] = useState(() => unitProgress(session));
  const [peak, setPeak] = useState(0);
  const reached = session.done ? 1 : Math.max(0, (unitProgress(session) - startProgress) / Math.max(Number.EPSILON, 1 - startProgress));
  // Derived state, adjusted during render (React's pattern for remembering a previous value).
  if (reached > peak) setPeak(reached);
  const unit = Math.max(peak, reached);
  const swipe = useRef<{ id: number; x: number; dx: number } | null>(null);
  const panel = useRef<HTMLElement>(null);
  const leaving = useRef(false);
  const continuing = useRef(false);

  function continueLearn() {
    if (continuing.current || busy) return;
    continuing.current = true;
    void mutate({ type: "continueLearn", sessionId: session.id, nextSessionId: crypto.randomUUID(), base: continuationDigest(workspace) })
      .then(saved => { if (!saved) continuing.current = false; });
  }

  /**
   * The result card leaves the way a flashcard does: it slides out to the side it was pushed and the next question
   * comes in. Swiping in either direction means «weiter»; only the card mode gives the direction a meaning.
   */
  function advance(direction: -1 | 1 = -1) {
    const element = panel.current;
    if (leaving.current) return;
    if (!element || prefersReducedMotion() || typeof element.animate !== "function") { setResult(null); return; }
    leaving.current = true;
    const from = element.style.transform || "translateX(0px)";
    element.animate([{ transform: from, opacity: 1 }, { transform: "translateX(" + direction * 110 + "%) rotate(" + direction * 6 + "deg)", opacity: 0 }],
      { duration: motionDuration(200), easing: "cubic-bezier(.4,0,1,1)" }).finished.finally(() => {
        element.style.transform = "";
        leaving.current = false;
        setResult(null);
      });
  }
  const submitted = useRef("");
  const q = question(workspace);
  const current = positionOf(session);
  const shown = result && (result.to === current || (result.to === null && result.from === current)) ? result : null;
  const deck = workspace.decks.find(item => item.id === session.deckId);
  const decks = sessionDecks(workspace, session);
  const mastered = session.initial.filter(id => (session.tally[id]?.streak ?? 0) >= 2);
  const open = session.initial.filter(id => (session.tally[id]?.streak ?? 0) < 2);
  const roundBreak = session.mode === "learn" && !session.done && session.round > 1 && session.cursor === 0 && openedRound !== current && !shown;
  const roundCorrect = session.initial.filter(id => level(session.tally[id]) > 0).length;
  const front = (id: string) => decks.flatMap(item => item.cards).find(card => card.id === id)?.[session.direction] ?? "";
  // While a result is visible the count already includes it, so the bar does not jump twice.
  const total = Math.max(1, session.queue.length);
  const answered = shown ? Math.min(total, Number(shown.from.split(":")[2]) + 1) : session.done ? total : session.cursor;

  async function submit(value: string, self?: boolean, show = true) {
    if (!q || submitted.current === current) return false;
    submitted.current = current;
    const from = current;
    const correct = self ?? (value !== "" && (q.kind === "choice" ? value === q.answer : accepts(q.deck, q.card, session.direction, value)));
    // Sound and colour on the same frame, before the server answers.
    if (show) {
      const match = correct && q.kind === "write" ? closestAnswer(q.deck, q.card, session.direction, value) : null;
      const correction = match && slipped(match.off) ? match.text : undefined;
      setResult({ q, submitted: value, correct, correction, from, to: null });
      play(correct ? (q.gold ? "gold" : "correct") : "wrong");
    }
    const wasSecure = secure(workspace, q.card.id, session.direction);
    const saved = await mutate({ type: "answer", sessionId: session.id, cursor: session.cursor, round: session.round, answer: value, self });
    if (!saved) submitted.current = "";
    const mastered = Boolean(saved && correct && !wasSecure && secure(saved.workspace, q.card.id, session.direction));
    const combo = saved?.workspace.session?.combo ?? 0;
    if (mastered) play("mastered");
    else if (correct && combo >= 5 && combo % 5 === 0) play("combo");
    if (!show) return Boolean(saved);
    if (saved) setResult(old => old && old.from === from ? { ...old, to: positionOf(saved.workspace.session) } : old);
    else setResult(old => old && old.from === from ? null : old);
    return Boolean(saved);
  }

  useKeys(Boolean(shown?.to), key => {
    if (!["Enter", "ArrowRight", " "].includes(key)) return false;
    advance();
    return true;
  });

  // A correct answer moves on by itself once it is saved; only mistakes wait for «Weiter», because that is where learning happens.
  const autoKey = shown?.correct && shown.to ? shown.from : "";
  const pause = shown?.correction ? SPELLING_MS : AUTO_ADVANCE_MS;
  useEffect(() => {
    if (!autoKey) return;
    // Someone who opened the examples is reading: then «Weiter» waits for them.
    const timer = window.setTimeout(() => { if (!document.querySelector("dialog[open]")) advance(); }, pause);
    return () => window.clearTimeout(timer);
  }, [autoKey, pause]);

  const answering = useAnswer({ key: draftKey + ":" + current, q: shown ? null : q, busy, direction: session.direction, submit,
    rate: async grade => Boolean(await mutate({ type: "rate", sessionId: session.id, cursor: session.cursor, grade })) });
  useKeys(!shown && !busy && !roundBreak && q?.kind === "choice", key => {
    const option = q?.options[Number(key) - 1];
    if (option) void submit(option);
    return Boolean(option);
  });

  const learning = session.mode === "learn" && session.initial.length > 0;
  const screen = {
    mode: session.mode, title: modeTitle[session.mode], detail: session.mixed?.length ? "Gemischt aus " + decks.length + " Sets" : deck?.title,
    back: session.done ? "Zum Set" : "Lernen unterbrechen", onBack,
    actions: (session.combo ?? 0) >= 3 && !session.done && <span className="combo-chip" key={session.combo} aria-label={"Combo: " + session.combo + " richtig in Folge"}>
      <Icon kind="flame" filled /> {session.combo}</span>,
    // «sitzen» is said every time: multiple choice alone never counts, so the number must not look broken.
    progress: learning ? <><ProgressLine progress={unit} /><span>{mastered.length} von {session.initial.length} sitzen</span></>
      : !session.done || shown ? <><ProgressLine progress={answered / total} /><span>{answered} von {total} beantwortet</span></> : null,
  };

  if (roundBreak) return <LearnScreen {...screen} main={<button key={"round:" + session.round} className="button primary" autoFocus={finePointer()} onClick={() => setOpenedRound(current)}>
    {session.round >= MAX_LEARN_ROUNDS ? "Letzte Runde starten" : "Runde " + session.round + " starten"}</button>}>
    <Milestone scene="juggle" title={"Runde " + (session.round - 1) + " geschafft"} score={<><strong>{roundCorrect}</strong> von {session.initial.length} richtig</>}>
      {/* The cards of this unit with their state: seeing them listed is the progress, not a number. */}
      <CardList items={session.initial.map(id => ({ id, text: front(id), level: level(session.tally[id]) }))} />
    </Milestone></LearnScreen>;

  if (session.done && !shown) return <Finish screen={screen} session={session} workspace={workspace} busy={busy} mastered={mastered} open={open} front={front} now={now}
    onBack={onBack} onStart={onStart} onStep={onStep} onHome={onHome} onContinue={continueLearn} />;

  const view = shown?.q ?? q;
  if (!view) return <LearnScreen {...screen}>{null}</LearnScreen>;
  const asked = shown ? shown.from : current;
  // Before the answer the button is already there, only quiet: tapping an option changes colours, never the layout.
  const next = shown ? <NextButton key={"next:" + shown.from} auto={shown.correct ? pause : undefined} disabled={shown.to === null} onClick={() => advance()} />
    : <button key="wait" className="button primary" disabled>Weiter</button>;
  const parts: Parts = view.kind === "choice" ? {
    zone: <Choices options={view.options} answer={view.answer} picked={shown ? shown.submitted : null} disabled={busy} onPick={option => void submit(option)} />,
    main: next,
    // Guessing teaches nothing: «Weiss ich nicht» shows the answer and brings the card back later. After a mistake an
    // example takes the same place, so nothing above has to move.
    more: !shown ? <button type="button" className="text-button" disabled={busy} onClick={() => void submit("")}>Weiss ich nicht</button>
      : !shown.correct && <ExampleHint examples={view.card.examples} answer={view.answer} />,
  } : shown ? { zone: <CorrectAnswer submitted={shown.submitted} answer={view.answer} correction={shown.correction} />, main: next }
    : answering(q?.kind === "rate" ? previewIntervals(workspace, q.card.id, session.direction, now) : undefined);

  return <LearnScreen {...screen} main={parts.main} more={parts.more}>
    <LearnPanel ref={panel} steady={asked} className="question" data-gold={view.gold || undefined} aria-labelledby="prompt"
      onPointerDown={event => {
        if (!shown?.to || leaving.current || !event.isPrimary) return;
        swipe.current = { id: event.pointerId, x: event.clientX, dx: 0 };
      }}
      onPointerMove={event => {
        const current = swipe.current;
        if (!current || current.id !== event.pointerId || !panel.current) return;
        current.dx = event.clientX - current.x;
        // The card follows the finger, so the swipe is visible before it counts.
        if (Math.abs(current.dx) > 6) panel.current.style.transform = "translateX(" + current.dx + "px) rotate(" + current.dx / 40 + "deg)";
      }}
      onPointerUp={event => {
        const current = swipe.current;
        swipe.current = null;
        if (!current || current.id !== event.pointerId || !panel.current) return;
        if (Math.abs(current.dx) > 70) advance(current.dx < 0 ? -1 : 1);
        else if (current.dx) {
          const element = panel.current;
          element.animate?.([{ transform: element.style.transform }, { transform: "translateX(0px)" }], { duration: motionDuration(220), easing: "cubic-bezier(.2,.8,.2,1)" });
          element.style.transform = "";
        }
      }}
      onPointerCancel={() => { swipe.current = null; if (panel.current) panel.current.style.transform = ""; }}
      // While a correct answer waits, a tap anywhere on the card skips the pause.
      onClick={event => { if (autoKey && !(event.target as HTMLElement).closest("button, a, input, textarea, details")) advance(); }}>
      <ExamplesButton key={asked} card={{ cardId: view.card.id, deckId: view.deck.id, question: view.prompt, answer: view.answer, examples: view.card.examples }} revealed={Boolean(shown)} />
      <div className="question-content" key={"prompt:" + asked}>
        {view.gold && <span className="question-top"><span className="gold-badge"><Icon kind="star" filled /> Zählt doppelt</span></span>}
        <h2 id="prompt" className="prompt" {...fitText(view.prompt)}>{view.prompt}</h2>
      </div>
      <div className="answer-zone" key={"zone:" + asked}>{parts.zone}</div>
    </LearnPanel></LearnScreen>;
}

/** What belongs to one state of a question: its middle, the wide button and the quiet action below it. */
type Parts = { zone: ReactNode; main?: ReactNode; more?: ReactNode };

/** After a wrong answer, the first own example shows the word in use, the moment it helps most. */
function ExampleHint({ examples, answer }: { examples?: string; answer: string }) {
  // The line that uses the answer shows it in context; otherwise the first line.
  const lines = exampleLines(examples);
  const line = lines.find(item => clozeFrom(item, answer)) ?? lines[0];
  return line ? <p className="answer-example"><Icon kind="cards" size="s" /> {line}</p> : null;
}

/** Round breaks and finish screens stand on the same surface as a question. */
function Milestone({ scene, title, score, children }: { scene: Scene; title: string; score?: ReactNode; children?: ReactNode }) {
  return <LearnPanel className="milestone" steady={title}>
    <Mascot scene={scene} size={96} />
    <h2>{title}</h2>
    {score && <p className="milestone-score">{score}</p>}
    {children}
  </LearnPanel>;
}

/** Cards with their state: open (orange), on the way (faint check) or learned (check). */
function CardList({ items }: { items: { id: string; text: string; level: number }[] }) {
  return <ul className="round-cards">{items.map(item => <li key={item.id} data-level={item.level}>
    <Icon kind={item.level > 0 ? "check" : "repeat"} size="s" /><span>{item.text}</span></li>)}</ul>;
}

/** «Weiter». After a correct answer it fills up while the pause runs, so moving on by itself is never a surprise. */
function NextButton({ disabled, auto, onClick }: { disabled?: boolean; auto?: number; onClick: () => void }) {
  return <button className="button primary next-button" data-auto={auto && !disabled ? true : undefined} disabled={disabled} autoFocus={finePointer()} onClick={onClick}
    style={{ "--auto-ms": (auto ?? 0) + "ms" } as CSSProperties}>Weiter</button>;
}

/** A result as one line: the mark and the words, no box. Green check for right, red cross for a wrong answer. */
function AnswerLine({ correct, text, label, other }: { correct: boolean; text: string; label: string; other?: string }) {
  // Close, but not right: the letters in which the two lines differ stand out, so nobody has to compare them.
  const pieces = other ? spelling(other, text) : null;
  return <p className="answer-line" data-result={correct ? "correct" : "incorrect"}>
    <Icon kind={correct ? "check" : "close"} /><span className="sr-only">{label}: </span>
    <span {...fitText(text)}>{pieces ? pieces.map((piece, i) => piece.missed ? <mark key={i}>{piece.text}</mark> : piece.text) : text}</span></p>;
}

function CorrectAnswer({ submitted, answer, correction }: { submitted: string; answer: string; correction?: string }) {
  // A slip is forgiven, but the line shows the right spelling with the corrected letters marked.
  const line = correction ?? submitted;
  return <>
    {correction ? <AnswerLine correct text={correction} other={submitted} label="Richtig, genau geschrieben" /> : <AnswerLine correct text={submitted} label="Richtig" />}
    {canon(line) !== canon(answer) && <p className="answer-note">Musterantwort: {answer}</p>}
  </>;
}

/** «10 Min», «1 Tag», «3 Wochen»: short enough to fit under a rating button. */
function span(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return minutes + " Min";
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + " Std";
  const days = Math.round(hours / 24);
  if (days < 14) return days === 1 ? "1 Tag" : days + " Tage";
  if (days < 60) return Math.round(days / 7) + " Wochen";
  return Math.round(days / 30) + " Monate";
}

type AnswerDraft = { answer: string; phase: "input" | "wrong" | "revealed" };
function isAnswerDraft(value: unknown): value is AnswerDraft {
  const draft = value as AnswerDraft | null;
  return typeof draft?.answer === "string" && draft.answer.length <= 3000 && ["input", "wrong", "revealed"].includes(draft.phase);
}

const emptyDraft: AnswerDraft = { answer: "", phase: "input" };
const loadDraft = (key: string) => parseStored(readStored(key), isAnswerDraft) ?? emptyDraft;

type AnswerProps = {
  /** One per question: a new key starts with an empty field, a reload brings back what was typed. */
  key: string; q: Question | null; busy: boolean; direction: Session["direction"];
  submit: (value: string, self?: boolean, show?: boolean) => Promise<boolean>;
  rate: (grade: 1 | 2 | 3 | 4) => Promise<boolean>;
};

/** Written, revealed and rated answers. Returns the parts of the question for its current state. */
function useAnswer({ key, q, busy, direction, submit: saveAnswer, rate: saveRate }: AnswerProps) {
  const [state, setState] = useState(() => ({ key, draft: loadDraft(key) }));
  if (state.key !== key) setState({ key, draft: loadDraft(key) });
  const { answer, phase } = state.key === key ? state.draft : emptyDraft;
  const sending = useRef("");
  function update(change: Partial<AnswerDraft>) {
    const next = { answer, phase, ...change };
    setState({ key, draft: next });
    writeStored(key, JSON.stringify(next));
  }
  async function once(run: () => Promise<boolean>) {
    if (sending.current === key) return;
    sending.current = key;
    if (await run()) writeStored(key, null);
    else sending.current = "";
  }
  const submit = (value: string, self?: boolean, show?: boolean) => void once(() => saveAnswer(value, self, show));
  const rate = (grade: 1 | 2 | 3 | 4) => void once(() => saveRate(grade));

  useKeys(phase === "revealed" && q?.kind === "rate" && !busy, pressed => {
    const grade = Number(pressed);
    if (grade >= 1 && grade <= 4) rate(grade as 1 | 2 | 3 | 4);
    return grade >= 1 && grade <= 4;
  });

  /** `intervals`, for review cards: how long until the card comes back for each grade. */
  return (intervals?: number[]): Parts => {
    if (!q) return { zone: null };
    function check(text: string) {
      if (!q || !text.trim() || busy) return;
      // The verdict is sent along: the correction of the set may be changed on another device before this answer arrives.
      if (accepts(q.deck, q.card, direction, text)) submit(text, true);
      else { update({ phase: "wrong" }); play("wrong"); }
    }
    if (q.kind === "write" && phase === "input") return {
      zone: <AnswerField value={answer} onChange={text => update({ answer: text })} onEnter={check} />,
      main: <button key="check" className="button primary" disabled={busy || !answer.trim()} onClick={() => check(answer)}>Prüfen</button>,
      more: <button className="text-button" type="button" onClick={() => update({ phase: "wrong" })}>Weiss ich nicht</button>,
    };
    if (q.kind === "write") return {
      zone: <>
        {answer.trim() && <AnswerLine correct={false} text={answer} other={q.answer} label="Deine Antwort" />}
        <AnswerLine correct text={q.answer} other={answer} label="Richtige Antwort" />
        <ExampleHint examples={q.card.examples} answer={q.answer} />
      </>,
      main: <button key="wrong" className="button primary next-button" disabled={busy} autoFocus={finePointer()} onClick={() => submit(answer, false, false)}>Weiter</button>,
      more: answer.trim() && <button className="text-button" disabled={busy} onClick={() => submit(answer, true, false)}>Meine Antwort war sinngemäss richtig</button>,
    };
    // Think first, then reveal: the answer appears under the question, the decision takes the place of the button.
    if (phase === "input") return { zone: null,
      main: <button key={"reveal:" + key} type="button" className="button primary" autoFocus={finePointer()} onClick={() => update({ phase: "revealed" })}>Antwort aufdecken</button> };
    return {
      zone: <p className="revealed-answer" {...fitText(q.answer)}>{q.answer}</p>,
      main: q.kind === "rate"
        ? grades.map((label, i) => <button key={label} className="button grade" data-grade={i + 1} disabled={busy} onClick={() => rate((i + 1) as 1 | 2 | 3 | 4)}
            aria-label={label + (intervals ? ", wieder in " + span(intervals[i]) : "")}><span className="grade-label"><Key>{String(i + 1)}</Key>{label}</span>{intervals && <small className="grade-next">{span(intervals[i])}</small>}</button>)
        : <><button key="again" className="button rate-again" disabled={busy} onClick={() => submit("", false, false)}><Icon kind="repeat" /> Noch nicht</button>
          <button key="known" className="button rate-known" disabled={busy} autoFocus={finePointer()} onClick={() => submit(answer, true, false)}><Icon kind="check" /> Kann ich</button></>,
    };
  };
}

type FinishProps = {
  screen: Omit<ComponentProps<typeof LearnScreen>, "children">;
  session: Session; workspace: Workspace; busy: boolean; mastered: string[]; open: string[]; front: (id: string) => string; now: number;
  onBack: () => void; onStart: Props["onStart"]; onContinue: () => void; onStep: (step: Step) => void; onHome: () => void;
};

/** The end of a round: what was reached and the one next step. */
function Finish({ screen, session, workspace, busy, mastered, open, front, now, onBack, onStart, onContinue, onStep, onHome }: FinishProps) {
  const step = nextStep(workspace, now, session.deckId);
  const deck = workspace.decks.find(item => item.id === session.deckId);
  const recent = workspace.mistakes[session.deckId + ":" + session.direction] ?? [];
  const selection = deck?.cards.filter(card => session.filter === "all" || (session.filter === "starred" ? card.starred : recent.includes(card.id))) ?? [];
  const otherOpen = selection.filter(card => !session.initial.includes(card.id) && learnable(workspace, card.id, session.direction)).length;
  const stop = <button className="text-button" onClick={onHome}>Fertig für heute</button>;
  // After every kind of round the same pair: one more small step, or stop for today.
  const go = (label: ReactNode, onClick: () => void) => <button className="button primary next-step" autoFocus={finePointer()} disabled={busy} onClick={onClick}>{label}</button>;
  const next = nextDock(step, session.deckId, onStep, onHome);
  const goal = <GoalBanner workspace={workspace} now={now} />;
  const end = ({ main, more, body }: { main: ReactNode; more?: ReactNode; body: ReactNode }) => <LearnScreen {...screen} main={main} more={more}>{body}</LearnScreen>;

  if (session.mode === "learn" && !session.initial.length) return end({
    main: go("Zum Set", onBack), more: <button className="text-button" onClick={() => onStart("cram")}>Trotzdem pauken</button>,
    body: <Milestone scene="music" title="Hier sitzt schon alles"><p>Alle Karten dieser Auswahl sitzen. Sie kommen zur Wiederholung, sobald sie fällig sind.</p></Milestone>,
  });

  if (session.mode === "learn") return end({
    main: open.length > 0 ? go("Offene Karten üben", onContinue)
      // The same set and selection go on; only when it is done does the next step look elsewhere.
      : otherOpen > 0 ? go(otherOpen > LEARN_UNIT ? "Nächste " + LEARN_UNIT + " Karten" : otherOpen === 1 ? "Letzte Karte lernen" : "Letzte " + otherOpen + " Karten", () => onStart("learn"))
      : next.main,
    more: open.length > 0 || otherOpen > 0 ? stop : next.more,
    body: <Milestone scene={open.length ? "coffee" : "cheer"} title={open.length ? "Lerneinheit beendet" : "Lerneinheit geschafft"} score={<><strong>{mastered.length}</strong> von {session.initial.length} sitzen</>}>
      {/* The same list as in the round break, so the unit reads as one story from start to finish. */}
      <CardList items={[...mastered.map(id => ({ id, text: front(id), level: 3 })), ...open.map(id => ({ id, text: front(id), level: 0 }))]} />
      {goal}
    </Milestone>,
  });

  if (session.mode === "cram") return end({
    main: session.mistakes.length > 0 ? go("Fehler pauken", () => onStart("cram", "mistakes")) : next.main,
    more: session.mistakes.length > 0 ? stop : next.more,
    body: <Milestone scene={session.mistakes.length ? "coffee" : "cheer"} title="Paukrunde beendet" score={<><strong>{session.correct}</strong> von {session.initial.length} richtig</>}>
      {session.mistakes.length > 0 && <CardList items={session.mistakes.map(id => ({ id, text: front(id), level: 0 }))} />}
      {goal}
    </Milestone>,
  });

  return end({ ...next, body: <Milestone scene={session.initial.length ? "cheer" : "sleep"} title={session.initial.length ? "Wiederholung erledigt" : "Nichts fällig"}>{goal}</Milestone> });
}
