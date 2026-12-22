import assert from "node:assert/strict";
import test from "node:test";
import { apply, empty, type Card, type Deck } from "../lib/learning.ts";
import { buildExam, examCorrect, examGrade, fitsExam, gradeText, isExamResult, type ExamDraft } from "../lib/exam.ts";

const deckOf = (cards: { front: string; back: string }[]): Deck => apply(empty(), { type: "save", title: "T", cards }, 1000).decks[0];
const words = deckOf(Array.from({ length: 12 }, (_, i) => ({ front: "Frage " + i, back: "Antwort " + i })));

test("Probeprüfung mischt drei Fragearten und fragt jede Karte höchstens einmal", () => {
  const exam = buildExam(words, words.cards, "front", 10, "s");
  assert.equal(exam.length, 10);
  assert.equal(new Set(exam.map(item => item.cardId)).size, 10);
  assert.deepEqual(new Set(exam.map(item => item.kind)), new Set(["choice", "write", "truth"]));
  for (const item of exam) if (item.kind === "choice") assert.ok(item.options.includes(item.answer));
});

test("«Stimmt das?» behauptet nie Falsches über eine Zwillingskarte", () => {
  const twins = deckOf([{ front: "A", back: "1" }, { front: "A", back: "2" }, { front: "B", back: "3" }, { front: "C", back: "4" }]);
  for (let i = 0; i < 40; i += 1) for (const item of buildExam(twins, twins.cards, "front", 4, String(i))) {
    if (item.kind === "truth" && !item.holds && item.prompt === "A") assert.ok(!["1", "2"].includes(item.statement));
  }
});

test("Lange Antworten werden beurteilt statt abgetippt", () => {
  const long = deckOf(Array.from({ length: 4 }, (_, i) => ({ front: "Frage " + i, back: (i + " ausführlich ").repeat(12) })));
  assert.ok(buildExam(long, long.cards, "front", 4, "s").every(item => item.kind === "truth"));
});

test("Bewertung: leere Antwort ist falsch, Schreiben akzeptiert Varianten", () => {
  const card: Card = { ...words.cards[0], backAliases: ["Lösung"] };
  const deck = { ...words, cards: [card, ...words.cards.slice(1)] };
  const write = { kind: "write", cardId: card.id, prompt: card.front, answer: card.back } as const;
  assert.equal(examCorrect(write, undefined, deck, "front"), false);
  assert.equal(examCorrect(write, "  ", deck, "front"), false);
  assert.equal(examCorrect(write, "lösung", deck, "front"), true);
  const truth = { ...write, kind: "truth", statement: "x", holds: false } as const;
  assert.equal(examCorrect(truth, "false", deck, "front"), true);
  assert.equal(examCorrect(truth, "true", deck, "front"), false);
});

test("Schweizer Note: 60 Prozent sind eine 4", () => {
  assert.deepEqual([0, 6, 8, 10].map(right => gradeText(examGrade(right, 10))), ["1.0", "4.0", "5.0", "6.0"]);
  assert.equal(examGrade(2, 3), 4.3);
});

test("Eine begonnene Prüfung lässt sich fortsetzen, solange ihre Karten gleich sind", () => {
  const questions = buildExam(words, words.cards, "front", 10, "s");
  const draft: ExamDraft = JSON.parse(JSON.stringify({ direction: "front", questions, answers: { 0: "x" }, index: 1 }));
  assert.ok(fitsExam(draft, words, "front"));
  assert.ok(!fitsExam(draft, words, "back"), "andere Richtung");
  const broken: unknown[] = [Object.assign({}, draft, { index: 10 }), Object.assign({}, draft, { questions: [] }), {}, null];
  for (const value of broken) assert.ok(!fitsExam(value, words, "front"));
  const edited = { ...words, cards: words.cards.map(card => card.id === questions[3].cardId ? { ...card, back: "neu" } : card) };
  assert.ok(!fitsExam(draft, edited, "front"), "bearbeitete Karte");
});

test("Eine abgegebene Prüfung lässt sich nur ansehen, wenn zu jeder Aufgabe eine Bewertung gespeichert ist", () => {
  const question = { cardId: "a", kind: "write" as const, prompt: "die Frist", answer: "deadline", options: [], statement: "", holds: true };
  const result = { questions: [question, { ...question, kind: "truth" as const }], answers: { 0: "deadline" }, marks: [true, false] };
  assert.ok(isExamResult(result));
  assert.ok(isExamResult(JSON.parse(JSON.stringify(result))), "auch nach dem Speichern auf dem Gerät");
  for (const broken of [null, "x", {}, { ...result, questions: [] }, { ...result, marks: [true] }, { ...result, answers: null }, { ...result, questions: [question, { ...question, kind: "neu" }] }])
    assert.equal(isExamResult(broken), false, JSON.stringify(broken));
});

test("Eine grosse Probeprüfung liest die Fragen nicht für jede mögliche Antwort neu", () => {
  let reads = 0;
  const cards = Array.from({ length: 400 }, (_, i) => ({ id: crypto.randomUUID(),
    get front() { reads++; return "Frage " + i; }, back: "Antwort " + i,
    frontAliases: [], backAliases: [], starred: false }));
  const exam = buildExam({ id: crypto.randomUUID(), title: "Test", cards }, cards, "front", 40, "s");
  assert.equal(exam.length, 40);
  assert.ok(reads < 5 * cards.length * exam.length, "Fragen wurden " + reads + "-mal gelesen");
});

test("Auch ohne Ablenkantwort muss niemand lange Lösungen abtippen", () => {
  const back = "Eine lange Beispielantwort. ".repeat(6);
  const deck = deckOf(Array.from({ length: 4 }, (_, i) => ({ front: "Frage " + i, back })));
  const exam = buildExam(deck, deck.cards, "front", 4, "s");
  assert.ok(exam.every(item => item.kind === "truth" && item.holds && item.statement === back.trim()));
});
