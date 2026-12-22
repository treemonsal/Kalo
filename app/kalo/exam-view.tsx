"use client";

import { useEffect, useRef, useState } from "react";
import type { Card, Deck, Direction } from "../../lib/learning";
import { EXAM_MIN_CARDS, EXAM_SIZES, buildExam, examCorrect, examGrade, fitsExam, gradeText, type ExamDraft, type ExamQuestion } from "../../lib/exam";
import { saveGrade } from "./exam-grade";
import { Icon } from "./icons";
import { Mascot } from "./mascot";
import { finePointer, motionDuration, textSize } from "./motion";
import ProgressLine from "./progress-beam";
import { Dock } from "./progress-ui";
import { play } from "./sound";
import { parseStored, readStored, writeStored } from "./storage";

type Props = {
  deck: Deck; cards: Card[]; direction: Direction;
  /** Records one answer as learning progress. False when it could not be saved. */
  onSort: (cardId: string, correct: boolean) => Promise<boolean>;
  onLeave: () => void; onPractise: () => void;
};
type Phase = "ready" | "run" | "done";

/** A mock exam: mixed questions without feedback, corrected at the end with a Swiss grade. */
export default function ExamView({ deck, cards, direction, onSort, onLeave, onPractise }: Props) {
  const sizes = [...EXAM_SIZES.filter(size => size < cards.length), cards.length].slice(0, 3);
  const [size, setSize] = useState(sizes[0]);
  const [phase, setPhase] = useState<Phase>("ready");
  const draftKey = "kalo-exam:" + deck.id;
  const [draft, setDraft] = useState(() => parseStored(readStored(draftKey), (value): value is ExamDraft => fitsExam(value, deck, direction)));
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [index, setIndex] = useState(0);
  const moving = useRef(0);
  const submitted = useRef(false);
  useEffect(() => () => window.clearTimeout(moving.current), []);
  useEffect(() => {
    if (phase === "run" && Object.values(answers).some(text => text.trim())) writeStored(draftKey, JSON.stringify({ direction, questions, answers, index } satisfies ExamDraft));
  }, [phase, draftKey, direction, questions, answers, index]);

  const question = questions[index];
  const answer = answers[index] ?? "";
  const last = index === questions.length - 1;
  const open = questions.filter((_, i) => !answers[i]?.trim()).length;
  const correct = (i: number) => examCorrect(questions[i], answers[i], deck, direction);
  const right = questions.filter((_, i) => correct(i)).length;
  const grade = examGrade(right, questions.length);
  const enough = cards.length >= EXAM_MIN_CARDS;

  function drop() {
    writeStored(draftKey, null);
    setDraft(null);
  }

  function resume(from: ExamDraft) {
    submitted.current = false;
    setQuestions(from.questions);
    setAnswers(from.answers);
    setIndex(from.index);
    setPhase("run");
  }

  function begin() {
    drop();
    submitted.current = false;
    setQuestions(buildExam(deck, cards, direction, size, crypto.randomUUID()));
    setAnswers({});
    setIndex(0);
    setPhase("run");
  }

  function go(next: number) {
    window.clearTimeout(moving.current);
    setIndex(Math.max(0, Math.min(questions.length - 1, next)));
  }

  /** A picked answer shows for a moment, then the next question comes. The last one waits for «Abgeben». */
  function pick(value: string) {
    setAnswers(old => ({ ...old, [index]: value }));
    window.clearTimeout(moving.current);
    if (!last) moving.current = window.setTimeout(() => go(index + 1), motionDuration(260));
  }

  async function finish() {
    if (submitted.current) return;
    submitted.current = true;
    window.clearTimeout(moving.current);
    drop();
    setPhase("done");
    saveGrade(deck.id, grade);
    play(grade >= 4 ? "mastered" : "wrong");
    for (let i = 0; i < questions.length; i += 1) {
      // One answer that cannot be saved would block all later ones as well; the app shows why.
      if (!await onSort(questions[i].cardId, correct(i))) return;
    }
  }

  const header = <div className="study-top">
    <button className="icon-button" aria-label="Zurück zum Set" title="Zurück zum Set" onClick={onLeave}><Icon kind="back" /></button>
    <div className="toolbar-title"><h1>Probeprüfung</h1><span className="counter">{deck.title}</span></div>
    {phase === "run" && <button className="icon-button" aria-label="Vorherige Frage" title="Vorherige Frage" disabled={index === 0} onClick={() => go(index - 1)}><Icon kind="chevronLeft" /></button>}
  </div>;

  if (phase === "ready" && draft) return <>{header}
    <section className="panel stage exam-intro">
      <div className="milestone-body">
        <Mascot scene="wave" size={96} />
        <h2>Deine Prüfung wartet</h2>
        <p>{Object.values(draft.answers).filter(text => text.trim()).length} von {draft.questions.length} beantwortet</p>
      </div>
      <Dock main={<button className="button primary start" autoFocus={finePointer()} onClick={() => resume(draft)}>Weitermachen</button>}
        more={<button className="text-button" onClick={drop}>Neu beginnen</button>} />
    </section></>;

  if (phase === "ready") return <>{header}
    <section className="panel stage exam-intro">
      <div className="milestone-body">
        <Mascot scene={enough ? "write" : "think"} size={96} />
        <h2>{enough ? "Wie bereit bist du?" : "Noch zu wenige Karten"}</h2>
        <p>{enough ? "Gemischte Fragen ohne Hilfe. Auflösung und Note gibt es am Schluss." : "Für eine Prüfung braucht es mindestens " + EXAM_MIN_CARDS + " Karten in der Auswahl."}</p>
        {enough && sizes.length > 1 && <fieldset className="appearance exam-sizes"><legend className="sr-only">Anzahl Fragen</legend>
          {sizes.map(value => <label key={value}><input type="radio" name="exam-size" checked={size === value} onChange={() => setSize(value)} /><span>{value}</span></label>)}
        </fieldset>}
      </div>
      <Dock main={<button className={"button primary" + (enough ? " start" : "")} autoFocus={finePointer()} onClick={enough ? begin : () => onLeave()}>{enough ? "Prüfung starten" : "Zum Set"}</button>} />
    </section></>;

  if (phase === "done") {
    const wrong = questions.flatMap((item, i) => correct(i) ? [] : [{ item, given: answers[i]?.trim() ?? "" }]);
    return <>{header}
      <section className="panel milestone stage exam-result">
        <div className="milestone-body">
          <Mascot scene={grade >= 4 ? "cheer" : "read"} size={96} />
          <p className="exam-grade" data-passed={grade >= 4} role="status" aria-label={"Note " + gradeText(grade) + ", " + right + " von " + questions.length + " richtig"}><strong>{gradeText(grade)}</strong><span>{right} von {questions.length} richtig</span></p>
          {wrong.length > 0 && <section aria-labelledby="exam-wrong"><h2 id="exam-wrong">Das schaust du nochmals an</h2>
            <ul className="exam-wrong">{wrong.map(({ item, given }) => <li key={item.cardId}>
              <strong>{item.prompt}</strong><span>{item.answer}</span>
              <small>{!given ? "Keine Antwort" : item.kind === "truth" ? "«" + item.statement + "» " + (item.holds ? "stimmt" : "stimmt nicht") : "Deine Antwort: " + given}</small></li>)}</ul></section>}
        </div>
        <Dock main={wrong.length ? <button className="button primary" onClick={onPractise}>{"Fehler üben"}</button> : <button className="button primary" onClick={() => onLeave()}>Zum Set</button>}
          more={<button className="text-button" onClick={() => setPhase("ready")}>Neue Prüfung</button>} />
      </section></>;
  }

  return <>{header}
    <div className="study-progress"><ProgressLine progress={(questions.length - open) / questions.length} /><span>{index + 1} von {questions.length}</span></div>
    <section className="panel question stage" aria-labelledby="prompt">
      <div className="question-content" key={"prompt:" + index}>
        <h2 id="prompt" className="prompt" data-size={textSize(question.prompt)}>{question.prompt}</h2>
        {question.kind === "truth" && <p className="exam-statement" data-size={textSize(question.statement)}>{question.statement}</p>}
      </div>
      <div className="answer-zone" key={"zone:" + index}>
        {question.kind === "write"
          ? <label className="answer-field"><span className="sr-only">Deine Antwort</span><input type="text" className="exam-input" value={answer} maxLength={3000} placeholder="Deine Antwort" autoFocus={finePointer()}
              autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint={last ? "done" : "next"}
              onChange={event => setAnswers(old => ({ ...old, [index]: event.target.value }))}
              onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing && !last) { event.preventDefault(); go(index + 1); } }} /></label>
          : <div className="answers" data-pair={question.kind === "truth" || undefined}>{(question.kind === "truth" ? ["true", "false"] : question.options).map(option =>
              <button key={option} className="answer" aria-pressed={answer === option} onClick={() => pick(option)}>
                <span>{question.kind === "truth" ? option === "true" ? "Stimmt" : "Stimmt nicht" : option}</span></button>)}</div>}
      </div>
      <Dock main={last ? <button className="button primary" onClick={() => void finish()}>Abgeben</button>
        : <button className="button primary" disabled={!answer.trim()} onClick={() => go(index + 1)}>Weiter</button>}
        more={last ? open > 0 && <span className="muted">{open === 1 ? "1 Frage noch offen" : open + " Fragen noch offen"}</span>
          : !answer.trim() && <button className="text-button" onClick={() => go(index + 1)}>Überspringen</button>} />
    </section></>;
}
