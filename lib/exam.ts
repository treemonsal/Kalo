/** «Probeprüfung»: which questions are asked and how they are graded, shared by the view and the tests. */
import { canon } from "./spelling.ts";
import { acceptedForms, accepts, choices, shuffle, type Card, type Deck, type Direction, type Shuffle } from "./learning.ts";

export const EXAM_MIN_CARDS = 4;
export const EXAM_SIZES = [10, 20, 40] as const;
/** Longer answers are read, not typed or picked from a list. */
const LONG = 110;

export type ExamQuestion = { cardId: string; prompt: string; answer: string } & (
  | { kind: "choice"; options: string[] }
  | { kind: "write" }
  /** «Stimmt das?»: the right answer or that of another card. */
  | { kind: "truth"; statement: string; holds: boolean });

const answerOf = (card: Card, direction: Direction) => card[direction === "front" ? "back" : "front"];

/** Picks cards at random and mixes three kinds of questions, as far as the set allows each of them. */
export function buildExam(deck: Deck, cards: Card[], direction: Direction, count: number, seed: string, order: Shuffle = shuffle): ExamQuestion[] {
  const kinds = ["choice", "write", "truth"] as const;
  return order(cards).slice(0, count).map((card, index) => {
    const base = { cardId: card.id, prompt: card[direction], answer: answerOf(card, direction) };
    const wanted = kinds[index % kinds.length];
    if (wanted === "choice" && base.answer.length <= LONG) {
      const options = choices(deck, card, direction, seed + ":" + index);
      if (options.length) return { ...base, kind: "choice", options };
    }
    if (wanted === "truth" || base.answer.length > LONG) {
      const holds = order([true, false])[0];
      // Keep plausible alternatives when available. Long cards and small sets need a fallback.
      let alternative = choices(deck, card, direction, seed + ":" + index).find(option => option !== base.answer);
      if (!alternative) {
        const accepted = acceptedForms(deck, card, direction);
        alternative = order(deck.cards).map(item => answerOf(item, direction)).find(text => !accepted.has(canon(text)));
      }
      if (alternative) return { ...base, kind: "truth", holds, statement: holds ? base.answer : alternative };
      if (base.answer.length > LONG) return { ...base, kind: "truth", holds: true, statement: base.answer };
    }
    return { ...base, kind: "write" };
  });
}

/** A started exam, kept on the device so that leaving, a back gesture or a closed app never costs the answers. */
export type ExamDraft = { direction: Direction; questions: ExamQuestion[]; answers: Record<number, string>; index: number };

/** A draft fits as long as every question still matches its card; after an edit the exam starts anew. */
export function fitsExam(value: unknown, deck: Deck, direction: Direction): value is ExamDraft {
  const draft = value as Partial<ExamDraft> | null;
  return Boolean(draft && draft.direction === direction && Array.isArray(draft.questions) && draft.questions.length && draft.answers && typeof draft.answers === "object"
    && Number.isInteger(draft.index) && draft.index! >= 0 && draft.index! < draft.questions.length
    && draft.questions.every(item => deck.cards.some(card => card.id === item?.cardId && card[direction] === item.prompt && answerOf(card, direction) === item.answer)));
}

/** A handed-in exam, kept on the device so every question can be looked at again later. Marks are stored: cards may change afterwards. */
export type ExamResult = { questions: ExamQuestion[]; answers: Record<number, string>; marks: boolean[] };
export function isExamResult(value: unknown): value is ExamResult {
  const result = value as Partial<ExamResult> | null;
  return Boolean(result && Array.isArray(result.questions) && result.questions.length && result.answers && typeof result.answers === "object"
    && Array.isArray(result.marks) && result.marks.length === result.questions.length
    && result.questions.every(item => typeof item?.prompt === "string" && typeof item.answer === "string" && ["choice", "write", "truth"].includes(item.kind)));
}

/** An empty answer counts as wrong, like on paper. */
export function examCorrect(question: ExamQuestion, answer: string | undefined, deck: Deck, direction: Direction) {
  if (!answer?.trim()) return false;
  if (question.kind === "truth") return answer === String(question.holds);
  if (question.kind === "choice") return answer === question.answer;
  const card = deck.cards.find(item => item.id === question.cardId);
  return Boolean(card && accepts(deck, card, direction, answer));
}

/** The Swiss school grade from 1 to 6 in tenths. 60 percent is exactly a 4, the pass mark. */
export function examGrade(correct: number, total: number) {
  return Math.round((correct / Math.max(1, total) * 5 + 1) * 10) / 10;
}

export const gradeText = (grade: number) => grade.toFixed(1);
