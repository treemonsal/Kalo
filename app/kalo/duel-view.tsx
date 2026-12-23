"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { seconds } from "../../lib/match";
import { Choices } from "./answers";
import { Icon } from "./icons";
import LearnScreen, { LearnPanel } from "./learn-screen";
import { Mascot } from "./mascot";
import { finePointer, fitText } from "./motion";
import ProgressLine from "./progress-beam";
import { play } from "./sound";
import type { DuelData, Mutate } from "./types";

type Props = { token: string; mutate: Mutate; onHome: () => void; onShare: (token: string, title: string) => void };

/** Ten quick choice questions against the clock. Everyone answers the same questions; the first attempt counts. */
export default function DuelView({ token, mutate, onHome, onShare }: Props) {
  const [duel, setDuel] = useState<DuelData | null>(null);
  const [failed, setFailed] = useState("");
  const [phase, setPhase] = useState<"intro" | "play" | "done">("intro");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  /** Without its result on the server a finished duel does not count for the others. */
  const [sending, setSending] = useState<"idle" | "busy" | "failed">("idle");
  const started = useRef(0);

  useEffect(() => {
    let active = true;
    fetch("/api/workspace?duel=" + token, { cache: "no-store" }).then(async response => {
      const body = await response.json() as { duel: DuelData; error?: string };
      if (!active) return;
      if (!response.ok) { setFailed(body.error ?? "Dieses Duell gibt es nicht mehr."); return; }
      setDuel(body.duel);
      if (body.duel.played) setPhase("done");
    }).catch(() => { if (active) setFailed("Das Duell konnte nicht geladen werden. Prüfe die Verbindung."); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (phase !== "play") return;
    const timer = window.setInterval(() => setElapsed(Date.now() - started.current), 100);
    return () => window.clearInterval(timer);
  }, [phase]);

  async function send(given: string[], ms: number) {
    setSending("busy");
    const result = await mutate({ type: "duelResult", token, answers: given, ms }, { silent: true, queue: true });
    setSending(result?.duel ? "idle" : "failed");
    if (result?.duel) { setDuel(result.duel); play(result.duel.place === 0 ? "goal" : "correct"); }
  }

  function pick(option: string) {
    if (!duel || picked !== null) return;
    const question = duel.questions[index];
    setPicked(option);
    play(option === question.answer ? "correct" : "wrong");
    const next = [...answers, option];
    window.setTimeout(() => {
      setPicked(null);
      setAnswers(next);
      if (index + 1 < duel.questions.length) { setIndex(index + 1); return; }
      const ms = Date.now() - started.current;
      setElapsed(ms);
      setPhase("done");
      void send(next, ms);
    }, 450);
  }

  useLayoutEffect(() => {
    if (phase !== "play" || !duel) return;
    const key = (event: KeyboardEvent) => {
      const option = duel.questions[index]?.options[Number(event.key) - 1];
      if (option) pick(option);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const screen = { mode: "duel", title: duel?.title ?? "Duell", detail: duel ? "Duell von " + duel.ownerName : undefined, back: "Zurück zu Home", onBack: onHome };
  if (failed) return <LearnScreen {...screen} main={<button className="button primary" onClick={onHome}>Zu Home</button>}>
    <LearnPanel className="milestone" steady="failed"><Mascot scene="search" size={96} /><h2>Duell nicht verfügbar</h2><p>{failed}</p></LearnPanel></LearnScreen>;
  if (!duel) return <LearnScreen {...screen}><div className="learn-panel skeleton" aria-label="Duell wird geladen" /></LearnScreen>;
  const question = duel.questions[index];
  const correct = answers.filter((answer, i) => answer === duel.questions[i]?.answer).length;

  if (phase === "intro") return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={() => { started.current = Date.now(); setPhase("play"); }}>Los geht’s</button>}>
    <LearnPanel className="milestone" steady="intro">
      <Mascot scene="juggle" size={96} />
      <h2>{duel.questions.length} Fragen gegen die Uhr</h2>
      <p>Alle beantworten dieselben Fragen. Es zählt zuerst, wie viele richtig sind, dann die Zeit. Du hast einen Versuch.</p>
    </LearnPanel></LearnScreen>;

  if (phase === "play" && question) return <LearnScreen {...screen}
    actions={<span className="learn-time" aria-live="off">{seconds(elapsed)}</span>}
    progress={<><ProgressLine progress={index / duel.questions.length} /><span>{index + 1} von {duel.questions.length}</span></>}>
    <LearnPanel className="question" steady={index}>
      <div className="question-content" key={"prompt:" + index}><h2 className="prompt" {...fitText(question.prompt)}>{question.prompt}</h2></div>
      <div className="answer-zone" key={"zone:" + index}><Choices options={question.options} answer={question.answer} picked={picked} onPick={pick} /></div>
    </LearnPanel></LearnScreen>;

  return <LearnScreen {...screen}
    main={sending === "failed" ? <button className="button primary" onClick={() => void send(answers, elapsed)}><Icon kind="repeat" /> Erneut versuchen</button>
      : <button className="button primary" onClick={() => onShare(token, duel.title)}><Icon kind="share" /> Herausfordern</button>}
    more={<button className="text-button" onClick={onHome}>Zu Home</button>}>
    <LearnPanel className="milestone" steady="done">
      {duel.place !== null && <Mascot scene={duel.place === 0 ? "cheer" : "sad"} size={96} />}
      {answers.length > 0 && <><h2>{correct} von {duel.questions.length} richtig</h2><p>in {seconds(elapsed)}</p></>}
      <ol className="duel-results">{duel.results.map((result, i) => <li key={result.name + i} data-first={i === 0} data-own={i === duel.place || undefined}>
        <span className="duel-rank">{i + 1}</span><strong>{i === duel.place ? "Du" : result.name}</strong><span>{result.correct}/{duel.questions.length} · {seconds(result.ms)}</span>
      </li>)}</ol>
      {sending === "idle" && duel.place === null && <p>Bei diesem Duell haben schon {duel.results.length} Leute mitgemacht. Dein Ergebnis zählt nicht mehr dazu.</p>}
      {sending === "busy" && <p role="status">Ergebnis wird gespeichert …</p>}
      {sending === "failed" && <p className="error-text" role="alert">Dein Ergebnis ist noch nicht gespeichert. Prüfe die Verbindung und versuche es nochmals.</p>}
    </LearnPanel></LearnScreen>;
}
