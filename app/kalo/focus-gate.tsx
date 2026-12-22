"use client";

import { useEffect, useRef, useState } from "react";
import { choices, shuffle, type Deck } from "../../lib/learning";
import { Choices } from "./answers";
import { Icon } from "./icons";
import LearnScreen, { LearnPanel } from "./learn-screen";
import { Mascot } from "./mascot";
import { fitText, haptic } from "./motion";
import { play } from "./sound";

/** One calm breath in and one out, before stopping is even offered. */
const BREATH_MS = 3_500;
const HOLD_MS = 5_000;
const SOLVED_MS = 900;

/** A button that only counts when the finger stays on it. Letting go early empties it again. */
function HoldButton({ onDone, children }: { onDone: () => void; children: string }) {
  const [holding, setHolding] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    if (!holding) return;
    const timer = window.setTimeout(() => { haptic(); done.current(); }, HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [holding]);
  const stop = () => setHolding(false);
  return <button className="button hold-button" data-holding={holding || undefined} style={{ "--hold": HOLD_MS + "ms" } as React.CSSProperties}
    onPointerDown={event => { if (event.button === 0) { haptic(); setHolding(true); } }} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop} onBlur={stop}
    onKeyDown={event => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); if (!event.repeat) setHolding(true); } }} onKeyUp={stop}
    onContextMenu={event => event.preventDefault()}><span>{children}</span></button>;
}

type Question = { prompt: string; answer: string; options: string[] };
function draw(decks: readonly Deck[]): Question | null {
  for (const deck of shuffle([...decks])) for (const card of shuffle(deck.cards).slice(0, 12)) {
    const options = choices(deck, card, "front", String(Math.random()));
    if (options.length) return { prompt: card.front, answer: card.back, options };
  }
  return null;
}

/**
 * Stopping the focus takes a moment, so it is a decision and not a reflex: first one breath, then either a card answered
 * correctly or a long press. Going on is one tap at any time.
 */
export default function FocusGate({ minutes, decks, onStay, onStop }: { minutes: number; decks: readonly Deck[]; onStay: () => void; onStop: () => void }) {
  const [step, setStep] = useState<"in" | "out" | "choose" | "card">("in");
  const [question, setQuestion] = useState<Question | null>(() => draw(decks));
  const [picked, setPicked] = useState<string | null>(null);
  const stop = useRef(onStop);
  useEffect(() => { stop.current = onStop; });
  useEffect(() => {
    if (step !== "in" && step !== "out") return;
    const timer = window.setTimeout(() => setStep(step === "in" ? "out" : "choose"), BREATH_MS);
    return () => window.clearTimeout(timer);
  }, [step]);
  const solved = picked !== null && picked === question?.answer;
  useEffect(() => {
    if (!solved) return;
    const timer = window.setTimeout(() => stop.current(), SOLVED_MS);
    return () => window.clearTimeout(timer);
  }, [solved]);
  function pick(option: string) {
    haptic();
    setPicked(option);
    play(option === question?.answer ? "correct" : "wrong");
  }

  const stay = <button className="button primary" onClick={onStay}>Weiter im Fokus</button>;
  const wrong = picked !== null && !solved;
  return <LearnScreen mode="gate" title="Fokus anhalten" detail={minutes < 1 ? "Gerade erst angefangen" : minutes === 1 ? "1 Minute geschafft" : minutes + " Minuten geschafft"} back="Zurück zum Fokus" onBack={onStay}
    main={wrong ? <button className="button primary" onClick={() => { setQuestion(draw(decks)); setPicked(null); }}>Nächste Karte</button> : stay}
    more={wrong && <button className="text-button" onClick={onStay}>Weiter im Fokus</button>}>
    {step === "card" && question ? <LearnPanel steady={question.prompt} className="question">
      <h2 className="prompt" {...fitText(question.prompt)}>{question.prompt}</h2>
      <Choices options={question.options} answer={question.answer} picked={picked} onPick={pick} />
    </LearnPanel>
      : <LearnPanel steady="breath" className="gate">
        <div className="gate-breath" data-step={step} style={{ "--breath": BREATH_MS + "ms" } as React.CSSProperties}><Mascot scene={step === "choose" ? "plead" : "sleep"} growth={2} size={132} /></div>
        <h2 aria-live="polite">{step === "in" ? "Einatmen" : step === "out" ? "Ausatmen" : "Wirklich anhalten?"}</h2>
        <div className="gate-ways" data-ready={step === "choose" || undefined} inert={step !== "choose"}>
          {question && <button className="button" onClick={() => { haptic(); setStep("card"); }}><Icon kind="cards" /> Eine Karte lösen</button>}
          <HoldButton onDone={onStop}>5 Sekunden halten</HoldButton>
        </div>
      </LearnPanel>}
  </LearnScreen>;
}
