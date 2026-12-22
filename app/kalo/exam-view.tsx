"use client";

import { useEffect, useRef, useState } from "react";
import type { Card, Deck, Direction } from "../../lib/learning";
import { EXAM_MIN_CARDS, EXAM_SIZES, buildExam, examCorrect, examGrade, fitsExam, gradeText, isExamResult, type ExamDraft, type ExamQuestion, type ExamResult } from "../../lib/exam";
import { AnswerField } from "./answers";
import { saveGrade } from "./exam-grade";
import { Icon } from "./icons";
import LearnScreen, { LearnPanel } from "./learn-screen";
import { Mascot } from "./mascot";
import { finePointer, fitText, motionDuration } from "./motion";
import ProgressLine from "./progress-beam";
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
  const resultKey = "kalo-exam-result:" + deck.id;
  const [result, setResult] = useState(() => parseStored(readStored(resultKey), isExamResult));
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
    const marks = questions.map((_, i) => correct(i));
    const grade = examGrade(marks.filter(Boolean).length, marks.length);
    drop();
    setResult({ questions, answers, marks });
    writeStored(resultKey, JSON.stringify({ questions, answers, marks } satisfies ExamResult));
    setPhase("done");
    saveGrade(deck.id, grade);
    play(grade >= 4 ? "mastered" : "wrong");
    for (let i = 0; i < questions.length; i += 1) {
      // One answer that cannot be saved would block all later ones as well; the app shows why.
      if (!await onSort(questions[i].cardId, marks[i])) return;
    }
  }

  const screen = { mode: "exam", title: "Probeprüfung", detail: deck.title, onBack: onLeave };

  if (phase === "ready" && draft) return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={() => resume(draft)}>Weitermachen</button>}
    more={<button className="text-button" onClick={drop}>Neu beginnen</button>}>
    <LearnPanel className="milestone" steady="draft">
      <Mascot scene="wave" size={96} />
      <h2>Deine Prüfung wartet</h2>
      <p>{Object.values(draft.answers).filter(text => text.trim()).length} von {draft.questions.length} beantwortet</p>
    </LearnPanel></LearnScreen>;

  if (phase === "ready") return <LearnScreen {...screen}
    main={<button className="button primary" autoFocus={finePointer()} onClick={enough ? begin : () => onLeave()}>{enough ? "Prüfung starten" : "Zum Set"}</button>}
    more={result && <button className="text-button" onClick={() => setPhase("done")}>Letzte Prüfung ansehen</button>}>
    <LearnPanel className="milestone" steady="ready">
      <Mascot scene={enough ? "write" : "think"} size={96} />
      <h2>{enough ? "Wie bereit bist du?" : "Noch zu wenige Karten"}</h2>
      <p>{enough ? "Gemischte Fragen ohne Hilfe. Auflösung und Note gibt es am Schluss." : "Für eine Prüfung braucht es mindestens " + EXAM_MIN_CARDS + " Karten in der Auswahl."}</p>
      {enough && sizes.length > 1 && <fieldset className="appearance exam-sizes"><legend className="sr-only">Anzahl Fragen</legend>
        {sizes.map(value => <label key={value}><input type="radio" name="exam-size" checked={size === value} onChange={() => setSize(value)} /><span>{value}</span></label>)}
      </fieldset>}
    </LearnPanel></LearnScreen>;

  if (phase === "done" && result) {
    const flawless = result.marks.every(Boolean);
    return <LearnScreen {...screen}
      main={<button className="button primary" onClick={flawless ? onLeave : onPractise}>{flawless ? "Zum Set" : "Fehler üben"}</button>}
      more={<button className="text-button" onClick={() => setPhase("ready")}>Neue Prüfung</button>}>
      <Review result={result} /></LearnScreen>;
  }

  if (!question) return <LearnScreen {...screen}>{null}</LearnScreen>;
  return <LearnScreen {...screen}
    actions={<button className="icon-button" aria-label="Vorherige Frage" title="Vorherige Frage" disabled={index === 0} onClick={() => go(index - 1)}><Icon kind="chevronLeft" /></button>}
    progress={<><ProgressLine progress={(questions.length - open) / questions.length} /><span>{index + 1} von {questions.length}</span></>}
    main={last ? <button key="finish" className="button primary" onClick={() => void finish()}>Abgeben</button>
      : <button key="next" className="button primary" disabled={!answer.trim()} onClick={() => go(index + 1)}>Weiter</button>}
    more={last ? open > 0 && <span className="muted">{open === 1 ? "1 Frage noch offen" : open + " Fragen noch offen"}</span>
      : !answer.trim() && <button className="text-button" onClick={() => go(index + 1)}>Überspringen</button>}>
    <LearnPanel className="question" steady={index} aria-labelledby="prompt">
      <div className="question-content" key={"prompt:" + index}>
        <h2 id="prompt" className="prompt" {...fitText(question.prompt)}>{question.prompt}</h2>
        {question.kind === "truth" && <span className="exam-ask">Stimmt diese Antwort?</span>}
        {question.kind === "truth" && <p className="exam-statement" {...fitText(question.statement)}>{question.statement}</p>}
      </div>
      <div className="answer-zone" key={"zone:" + index}>
        {question.kind === "write"
          ? <AnswerField value={answer} hint={last ? "done" : "next"} onChange={text => setAnswers(old => ({ ...old, [index]: text }))} onEnter={last ? undefined : () => go(index + 1)} />
          : <div className="answers" data-pair={question.kind === "truth" || undefined}>{(question.kind === "truth" ? ["true", "false"] : question.options).map(option =>
              <button key={option} className="answer" aria-pressed={answer === option} onClick={() => pick(option)}>
                <span className="answer-text" {...fitText(option)}>{question.kind === "truth" ? truthText(option) : option}</span></button>)}</div>}
      </div>
    </LearnPanel></LearnScreen>;
}

const truthText = (answer: string) => answer === "true" ? "Stimmt" : "Stimmt nicht";
const shows = { all: "Alle", wrong: "Falsch", right: "Richtig" } as const;

/** After handing in: the grade, then every question with the own answer and the solution. */
function Review({ result }: { result: ExamResult }) {
  const [show, setShow] = useState<keyof typeof shows>("all");
  const right = result.marks.filter(Boolean).length;
  const total = result.marks.length;
  const grade = examGrade(right, total);
  const count = { all: total, wrong: total - right, right };
  return <LearnPanel className="exam-review" steady="review">
    <header className="exam-head">
      <Mascot scene={grade >= 4 ? "cheer" : "sad"} size={84} />
      <p className="exam-grade" data-passed={grade >= 4} role="status" aria-label={"Note " + gradeText(grade) + ", " + right + " von " + total + " richtig"}>
        <strong>{gradeText(grade)}</strong><span>{right} von {total} richtig</span></p>
    </header>
    {right > 0 && right < total && <fieldset className="appearance exam-filter"><legend className="sr-only">Aufgaben anzeigen</legend>
      {(Object.keys(shows) as (keyof typeof shows)[]).map(key => <label key={key}><input type="radio" name="exam-show" checked={show === key} onChange={() => setShow(key)} />
        <span>{shows[key]} {count[key]}</span></label>)}</fieldset>}
    <ol className="exam-list" aria-label="Alle Aufgaben">{result.questions.map((item, i) => {
      const good = result.marks[i];
      if (show !== "all" && (show === "right") !== good) return null;
      const given = result.answers[i]?.trim() ?? "";
      return <li key={i} data-mark={good ? "right" : "wrong"}>
        <span className="exam-mark" role="img" aria-label={good ? "Richtig" : "Falsch"}><Icon kind={good ? "check" : "close"} /></span>
        <div>
          <strong><span className="exam-number">{i + 1}.</span> {item.prompt}</strong>
          {item.kind === "truth" && <p>Stimmt das? {item.statement}</p>}
          <dl>
            <div data-role="given"><dt>Deine Antwort</dt><dd>{!given ? "Keine" : item.kind === "truth" ? truthText(given) : given}</dd></div>
            {/* A right answer is only repeated where it was written differently from the card. */}
            {(!good || item.kind === "truth" && !item.holds || item.kind !== "truth" && given !== item.answer) &&
              <div data-role="answer"><dt>{good ? "Auf der Karte" : "Richtig"}</dt><dd>{!good && item.kind === "truth" ? truthText(String(item.holds)) + (item.holds ? "" : ": " + item.answer) : item.answer}</dd></div>}
          </dl>
        </div>
      </li>;
    })}</ol>
  </LearnPanel>;
}
