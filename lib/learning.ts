import { DefaultScheduler, type Grade } from "ts-fsrs";
// DefaultScheduler loads its model on demand. Naming it here lets it arrive with the app instead of one round trip later.
import "ts-fsrs/models/fsrs-7";
import { z } from "zod";
import { canon, closest, forms, misses } from "./spelling.ts";

/** What one set holds, and with it one round and one pass through its cards. */
export const MAX_CARDS = 400;
const side = z.string().trim().min(1).max(1500);
const key = z.string().uuid();
export const cardInput = z.object({
  front: side, back: side,
  examples: z.string().trim().max(6000).optional(),
  frontAliases: z.array(side).max(12).default([]),
  backAliases: z.array(side).max(12).default([]),
  starred: z.boolean().default(false),
});
export const deckInput = z.object({
  title: z.string().trim().min(1).max(120),
  cards: z.array(cardInput).min(1).max(MAX_CARDS),
});
const cardShape = cardInput.extend({ id: key });
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const detailShape = { examDate: dateKey.nullable().optional(), subject: z.string().trim().max(40).nullable().optional() };
const deckShape = deckInput.extend({
  id: key, cards: z.array(cardShape).min(1).max(MAX_CARDS), ...detailShape,
  /** Typed answers have to be spelled exactly. Missing means the usual, relaxed way. */
  strict: z.boolean().optional(),
});
const directionShape = z.enum(["front", "back"]);
export const MAX_LEARN_ROUNDS = 4;
export const NEW_CARDS_PER_DAY = 10;
/** A learn session covers a small unit, so it ends with a clear result instead of running through a whole set. */
export const LEARN_UNIT = 8;
/** Far more than anyone needs; it only keeps a broken file from being imported. */
export const MAX_DECKS = 2000;
/** Kept compatible with pending offline rounds from earlier app versions. */
export const MAX_MIXED = 80;
const modeShape = z.enum(["learn", "cram", "review"]);
const filterShape = z.enum(["all", "starred", "mistakes"]);
const tallyShape = z.object({ seen: z.boolean(), streak: z.number().int().min(0).max(2), missed: z.boolean() });
const sessionShape = z.object({
  id: key, deckId: key, mode: modeShape, direction: directionShape, filter: filterShape, writing: z.boolean(),
  /** Further sets in a mixed review. Questions from several sets interleave, as in an exam. */
  mixed: z.array(key).max(MAX_MIXED).optional(),
  initial: z.array(key).max(MAX_CARDS), queue: z.array(key).max(MAX_CARDS), tally: z.record(tallyShape),
  cursor: z.number().int().min(0).max(MAX_CARDS), round: z.number().int().positive(), done: z.boolean(),
  correct: z.number().int().nonnegative(), mistakes: z.array(key).max(MAX_CARDS),
  combo: z.number().int().nonnegative().optional(), best: z.number().int().nonnegative().optional(),
  dueOnly: z.boolean().optional(),
});
const reviewShape = z.object({
  cardId: z.string().max(55), due: z.string().datetime(), lastReview: z.string().datetime().nullable(),
  stability: z.number().finite(), difficulty: z.number().finite(),
  stabilityFast: z.number().finite(),
  scheduledDays: z.number().finite(), scheduleStatus: z.enum(["new", "learning", "review"]),
  learningStep: z.number().int().nonnegative().optional(), reps: z.number().int().positive(),
  lapses: z.number().int().nonnegative(), state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  introduced: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
/** What happened on one calendar day (Zurich). Points count every card, gold cards count twice. */
const dayShape = z.object({
  cards: z.number().int().nonnegative(), points: z.number().int().nonnegative(), correct: z.number().int().nonnegative(),
  secured: z.number().int().nonnegative(), ms: z.number().nonnegative(),
  graded: z.number().int().nonnegative().optional(), gradedCorrect: z.number().int().nonnegative().optional(),
});
export type Day = z.infer<typeof dayShape>;

// Each swipe keeps just the data needed to restore that card. Older accounts have only lastSort.
const lastSortShape = z.object({
  id: key, deckId: key, cardId: key, direction: directionShape,
  before: reviewShape.nullable(), wasMistake: z.boolean(), after: z.string().datetime(), day: dateKey.optional(),
});
/** Where someone stands in the card mode of a set, so leaving and coming back continues the same pass. */
const passShape = z.object({
  filter: filterShape, order: z.array(key).max(MAX_CARDS), index: z.number().int().min(0).max(MAX_CARDS),
  known: z.array(key).max(MAX_CARDS), later: z.array(key).max(MAX_CARDS), done: z.boolean(), updated: z.number(),
});
export const MAX_PASSES = 40;
export const passKey = (deckId: string, direction: Direction) => deckId + ":" + direction;

export const workspaceShape = z.object({
  decks: z.array(deckShape).max(MAX_DECKS), session: sessionShape.nullable(),
  pausedSessions: z.array(sessionShape).optional(),
  reviews: z.record(reviewShape), progress: z.record(tallyShape), mistakes: z.record(z.array(key).max(MAX_CARDS)),
  lastSort: lastSortShape.nullable().optional(),
  earlierSorts: z.array(lastSortShape).max(399).optional(),
  passes: z.record(passShape).optional(),
  stats: z.object({ days: z.record(dayShape), lastAt: z.number().optional() }).optional(),
  goal: z.number().int().min(5).max(200).optional(),
  /** Best values so far, so a badge stays when cards become shaky again or a set is deleted. */
  records: z.object({ cards: z.number().int().nonnegative(), streak: z.number().int().nonnegative(),
    /** The day on which each badge was earned, by badgeKey. Missing for badges from before this was kept. */
    dates: z.record(dateKey).optional() }).optional(),
});
export type Card = z.infer<typeof cardShape>;
export type CardInput = z.input<typeof cardInput>;
export type Deck = z.infer<typeof deckShape>;
export type Direction = z.infer<typeof directionShape>;
export type Mode = z.infer<typeof modeShape>;
export type Filter = z.infer<typeof filterShape>;
export type Workspace = z.infer<typeof workspaceShape>;
export type Session = z.infer<typeof sessionShape>;
type Review = z.infer<typeof reviewShape>;

const position = { sessionId: key, cursor: z.number().int().nonnegative() };
export const actionShape = z.discriminatedUnion("type", [
  /**
   * `deckId` changes a set, `newId` is the ID a new one gets: a second try after a lost answer finds the set again.
   * Exam date and subject stay as they are when they are missing.
   */
  deckInput.extend({ type: z.literal("save"), deckId: key.optional(), newId: key.optional(), draftId: key.optional(), base: z.string().max(20).optional(), ...detailShape,
    cards: z.array(cardInput.extend({ id: key.optional() })).min(1).max(MAX_CARDS) }),
  z.object({ type: z.literal("delete"), deckId: key }),
  /** Every card of the set counts as new again. Points, streak, stars and the cards themselves stay. */
  z.object({ type: z.literal("resetDeck"), deckId: key }),
  z.object({ type: z.literal("star"), deckId: key, cardId: key, starred: z.boolean() }),
  /** Adds one example line to a card, for example a sentence from the dictionary. */
  z.object({ type: z.literal("addExample"), deckId: key, cardId: key, example: z.string().trim().min(1).max(700) }),
  /** Adds a single card to a set, for example a cloze card made from an example sentence. */
  z.object({ type: z.literal("addCard"), deckId: key, front: z.string().trim().min(1).max(1500), back: z.string().trim().min(1).max(1500) }),
  z.object({ type: z.literal("start"), deckId: key, mixed: z.array(key).max(MAX_MIXED).optional(), mode: modeShape, direction: directionShape, filter: filterShape, writing: z.boolean().default(false), dueOnly: z.boolean().optional(),
    /** The round as the device already built it: its ID and its cards in order. Device and server then ask the same questions. */
    round: z.object({ id: key, cards: z.array(key).max(MAX_CARDS), base: z.string().min(1).max(20).optional() }).optional() }),
  z.object({ type: z.literal("continueLearn"), sessionId: key, nextSessionId: key.optional(), base: z.string().min(1).max(20).optional() }),
  z.object({ type: z.literal("resumeSession"), sessionId: key }),
  z.object({ type: z.literal("answer"), ...position, round: z.number().int().positive(), answer: z.string().max(3000), self: z.boolean().optional() }),
  z.object({ type: z.literal("rate"), ...position, grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]) }),
  z.object({ type: z.literal("sortCard"), deckId: key, cardId: key, direction: directionShape, known: z.boolean(), sortId: key.optional(), previousSortId: key.optional() }),
  z.object({ type: z.literal("undoSort"), sortId: key }),
  z.object({ type: z.literal("cardPass"), deckId: key, direction: directionShape, filter: filterShape,
    order: z.array(key).max(MAX_CARDS), index: z.number().int().min(0).max(MAX_CARDS), known: z.array(key).max(MAX_CARDS), later: z.array(key).max(MAX_CARDS), done: z.boolean() }),
  z.object({ type: z.literal("setGoal"), goal: z.number().int().min(5).max(200) }),
  z.object({ type: z.literal("setDeckMeta"), deckId: key, ...detailShape, strict: z.boolean().optional() }),
  z.object({ type: z.literal("restore"), data: workspaceShape }),
]);
export type Action = z.input<typeof actionShape>;

const scheduler = await DefaultScheduler({ version: "FSRS-7", desiredRetention: 0.9,
  enableShortTerm: true, learningSteps: ["1m", "10m"], relearningSteps: ["10m"], enableFuzz: false });
const dayFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" });
/** The Zurich calendar day of a timestamp, as YYYY-MM-DD. */
export const dayOf = (now: number) => dayFormatter.format(now);
export const DEFAULT_GOAL = 20;
/** Breaks shorter than this count as learning time. */
const ACTIVE_GAP = 5 * 60_000;
/** Days with learning that an account keeps, and how far back a streak is counted. */
export const HISTORY_DAYS = 800;
const emptyDay = (): Day => ({ cards: 0, points: 0, correct: 0, secured: 0, ms: 0 });

function track(state: Workspace, now: number, change: { points?: number; correct?: boolean; secured?: boolean; cards?: number }) {
  const stats = state.stats ??= { days: {} };
  const key = dayOf(now);
  const day = stats.days[key] ??= emptyDay();
  day.cards = Math.max(0, day.cards + (change.cards ?? 1));
  day.points = Math.max(0, day.points + (change.points ?? 1));
  if (change.correct) day.correct += 1;
  if (change.correct !== undefined) {
    day.graded = (day.graded ?? 0) + 1;
    day.gradedCorrect = (day.gradedCorrect ?? 0) + Number(change.correct);
  }
  if (change.secured) day.secured += 1;
  if (stats.lastAt && now > stats.lastAt && now - stats.lastAt < ACTIVE_GAP) day.ms += now - stats.lastAt;
  stats.lastAt = Math.max(stats.lastAt ?? 0, now);
  // As many days as streakOf() looks back; with fewer a long streak would stop growing.
  const keys = Object.keys(stats.days).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - HISTORY_DAYS))) delete stats.days[old];
}
const blank = () => ({ seen: false, streak: 0, missed: false });
const reverse = (side: Direction): Direction => side === "front" ? "back" : "front";
const reviewKey = (id: string, direction: Direction) => id + ":" + direction;

/** Raised when the action was made against content that changed in the meantime. */
export class ConflictError extends Error {}

export type Shuffle = <T>(items: T[]) => T[];
export const shuffle: Shuffle = input => {
  const items = [...input];
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};

/**
 * Mixes what is still to come and leaves everything before `position` where it is. The item in front always changes, so
 * mixing is visible. With fewer than two items left there is nothing to mix: the same array comes back.
 */
export function mixRest(items: string[], position: number, order: Shuffle = shuffle): string[] {
  const rest = items.slice(position);
  if (rest.length < 2) return items;
  const mixed = order(rest);
  if (mixed[0] === rest[0]) mixed.push(mixed.shift()!);
  return [...items.slice(0, position), ...mixed];
}

function hash(text: string) {
  let value = 2166136261;
  for (const ch of text) value = Math.imul(value ^ ch.charCodeAt(0), 16777619);
  return value >>> 0;
}

/** Fingerprint of everything the editor can change, so stale editors cannot overwrite newer content. */
export function deckDigest(deck: Pick<Deck, "title" | "cards">) {
  return hash(JSON.stringify([deck.title, deck.cards.map(c => [c.id, c.front, c.back, c.frontAliases, c.backAliases, ...(c.examples ? [c.examples] : [])])])).toString(36);
}

/** Everything the editor writes, without the IDs that only the server gives. */
const wording = (deck: { title: string; cards: z.infer<typeof cardInput>[] }) =>
  JSON.stringify([deck.title, deck.cards.map(c => [c.front, c.back, c.frontAliases, c.backAliases, c.examples ?? ""])]);

/** Help text edits do not change the question that a saved swipe rating refers to. */
export function cardLearningDigest(card: Card) {
  return deckDigest({ title: "", cards: [{ ...card, examples: undefined }] });
}

/** Keep offline answers tied to the questions and recall stages actually seen, even across devices. */
export function roundDigest(state: Workspace, session: Pick<Session, "mode" | "direction" | "queue">) {
  const selected = new Set(session.queue);
  const cards = new Map(state.decks.flatMap(deck => deck.cards.filter(card => selected.has(card.id)).map(card => [card.id, card] as const)));
  return hash(JSON.stringify(session.queue.map(id => {
    const card = cards.get(id);
    const tally = session.mode === "learn" ? stage(state, reviewKey(id, session.direction)) : null;
    return [card && cardLearningDigest(card), tally && [tally.seen, tally.streak, tally.missed]];
  }))).toString(36);
}

/** A queued continuation must select the same cards and recall stages on every device. */
export function continuationDigest(state: Workspace) {
  const s = state.session, deck = state.decks.find(deck => deck.id === s?.deckId);
  return hash(JSON.stringify(s && deck ? [s.id, s.direction, s.filter, s.writing, s.done, s.round, s.cursor,
    deck.cards.map(card => [card.id, cardLearningDigest(card)]),
    s.initial.map(id => [id, s.tally[id], state.progress[reviewKey(id, s.direction)] ?? blank()])] : null)).toString(36);
}

export function empty(): Workspace {
  return { decks: [], session: null, reviews: {}, progress: {}, mistakes: {}, lastSort: null };
}

/** A forgotten card: it had graduated and was answered wrongly since. */
export const lapsed = (review: Review | undefined) => review?.state === 3;

/** Where a card stands in «Lernen». A forgotten one needs to be written once more. */
function stage(state: Workspace, key: string) {
  const progress = state.progress[key] ?? blank();
  return progress.streak === 2 && lapsed(state.reviews[key]) ? { seen: true, streak: 1, missed: true } : progress;
}

/** Whether «Lernen» still offers this side of a card. */
export const learnable = (state: Workspace, cardId: string, direction: Direction) => stage(state, reviewKey(cardId, direction)).streak < 2;

/** A card sits when it was learned in a learn session or has graduated in the review schedule, until it is forgotten again. */
export const secure = (state: Workspace, cardId: string, direction: Direction) =>
  state.reviews[reviewKey(cardId, direction)]?.state === 2 || !learnable(state, cardId, direction);

export type ImportSeparator = "\t" | ";" | ",";

function csvRows(text: string, separator: ";" | ",") {
  const rows: { fields: string[]; line: number; invalid: boolean }[] = [];
  let fields: string[] = [];
  let field = "";
  let line = 1;
  let start = 1;
  let quoted = false;
  let closed = false;
  let invalid = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\n") line += 1;
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === separator || char === "\n") {
      fields.push(field);
      field = "";
      closed = false;
      if (char === "\n") {
        rows.push({ fields, line: start, invalid });
        start = line;
        fields = [];
        invalid = false;
      }
    } else if (char === '"' && !closed && !field) {
      quoted = true;
    } else {
      if (closed || char === '"') invalid = true;
      field += char;
    }
  }
  rows.push({ fields: [...fields, field], line: start, invalid: invalid || quoted });
  return rows;
}

/** The text of an opened list. Excel saves a plain CSV in Windows-1252 and «Unicode Text» in UTF-16; read as UTF-8, every umlaut is lost. */
export function readText(bytes: Uint8Array) {
  const mark = bytes[0] << 8 | bytes[1];
  if (mark === 0xfffe || mark === 0xfeff) return new TextDecoder(mark === 0xfffe ? "utf-16le" : "utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** What separates the two columns, judged by the first line with text. A tab never belongs to a word, so it wins. */
export function guessSeparator(text: string): ImportSeparator {
  const line = text.split(/\r\n?|\n/).find(item => item.trim()) ?? "";
  return (["\t", ";", ","] as const).find(item => line.includes(item)) ?? "\t";
}

export function parseImport(text: string, separator: ImportSeparator = "\t") {
  const cards: CardInput[] = [];
  const errors: number[] = [];
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows = separator === "\t"
    ? source.split("\n").map((line, index) => ({ fields: line.split("\t"), line: index + 1, invalid: false }))
    : csvRows(source, separator);
  for (const { fields, line, invalid } of rows) {
    if (!invalid && fields.length === 1 && !fields[0].trim()) continue;
    const parsed = cardInput.safeParse({ front: fields[0], back: fields[1] });
    if (invalid || fields.length !== 2 || !parsed.success || cards.length >= MAX_CARDS) errors.push(line);
    else cards.push(parsed.data);
  }
  return { cards, errors };
}

function normal(text: string) {
  return text.normalize("NFC").toLocaleLowerCase("de-CH").trim().replace(/\s+/g, " ");
}

/** Everything a card accepts as an answer, its variants included. */
const answersOf = (card: Card, direction: Direction) => [card[reverse(direction)], ...(direction === "front" ? card.backAliases : card.frontAliases)];

/** Whether an answer is spelled like the card. */
export function matches(card: Card, direction: Direction, answer: string) {
  const typed = canon(answer);
  return answersOf(card, direction).some(value => forms(value).has(typed));
}

/** Other cards in the set with the same prompt: their answers are right too, the prompt cannot tell them apart. */
function twins(cards: Card[], card: Card, direction: Direction) {
  const prompt = normal(card[direction]);
  return cards.filter(item => item.id !== card.id && normal(item[direction]) === prompt);
}

/**
 * Whether a typed answer counts: spelled like the card or like another one that asks exactly the same thing. Unless the
 * set is strict, missing accents and small slips count too, but never the answer of a different card.
 */
export function accepts(deck: Pick<Deck, "cards" | "strict">, card: Card, direction: Direction, answer: string) {
  const same = [card, ...twins(deck.cards, card, direction)];
  if (same.some(item => matches(item, direction, answer))) return true;
  if (deck.strict) return false;
  const off = (item: Card) => Math.min(...answersOf(item, direction).flatMap(value => [...forms(value)]).map(value => misses(answer, value)));
  const own = Math.min(...same.map(off));
  return own < Infinity && !deck.cards.some(item => !same.includes(item) && off(item) < own);
}

/** The accepted wording closest to the submitted answer, including aliases and identical prompts. */
export function closestAnswer(deck: Pick<Deck, "cards">, card: Card, direction: Direction, answer: string) {
  let best = closest(answer, card[reverse(direction)]);
  if (best.off === 0) return best;
  for (const item of [card, ...twins(deck.cards, card, direction)]) {
    for (const value of answersOf(item, direction)) {
      if (value === card[reverse(direction)]) continue;
      const next = closest(answer, value);
      if (next.off < best.off) best = next;
      if (best.off === 0) return best;
    }
  }
  return best;
}

/** Wrong options come from actual cards. Check their exact forms once per prompt, without grading a typo for each one. */
export function acceptedForms(deck: Deck, card: Card, direction: Direction) {
  return new Set([card, ...twins(deck.cards, card, direction)].flatMap(item => answersOf(item, direction).flatMap(value => [...forms(value)])));
}

export function choices(deck: Deck, card: Card, direction: Direction, seed = "") {
  const correct = card[reverse(direction)];
  const other = new Map<string, { text: string; prompt: string }>();
  if (correct.length > 110) return [];
  const accepted = acceptedForms(deck, card, direction);
  for (const item of deck.cards) {
    const candidate = item[reverse(direction)];
    if (candidate.length <= 110 && !accepted.has(canon(candidate))) other.set(normal(candidate), { text: candidate, prompt: item[direction] });
  }
  if (other.size < 3) return [];
  // Distractors should look like plausible answers to this question, so the right one cannot be spotted by its form:
  // answers to similar questions (same question word) with a similar shape (word count, leading number, punctuation).
  const words = (text: string) => normal(text).split(" ");
  const ask = words(card[direction]);
  const shape = words(correct);
  const similarity = ({ text, prompt }: { text: string; prompt: string }) => {
    const asked = words(prompt);
    const answer = words(text);
    let score = 0;
    if (asked[0] === ask[0]) score += 3;
    if (asked[0] === ask[0] && asked[1] === ask[1]) score += 2;
    score -= Math.abs(answer.length - shape.length) * 0.8;
    if (/^\d/.test(text) === /^\d/.test(correct)) score += 1.5;
    if (/[.!?]$/.test(text) === /[.!?]$/.test(correct)) score += 1;
    if (text.includes(",") === correct.includes(",")) score += 0.5;
    return score - Math.abs(text.length - correct.length) / 25;
  };
  // Distractors stay stable for a card, but their order changes with every round.
  const stable = (text: string) => hash(card.id + text);
  const order = (text: string) => hash(seed + card.id + text);
  const distractors = [...other.values()].map(item => ({ text: item.text, score: similarity(item), tie: stable(item.text) }))
    .sort((a, b) => b.score - a.score || a.tie - b.tie)
    .slice(0, 3).map(item => item.text);
  return [correct, ...distractors].sort((a, b) => order(a) - order(b));
}

/** The sets of a round: its own set and, for a mixed review, the others. */
export function sessionDecks(state: Workspace, session: Pick<Session, "deckId" | "mixed">) {
  const ids = new Set([session.deckId, ...(session.mixed ?? [])]);
  return state.decks.filter(deck => ids.has(deck.id));
}

/** The set a card belongs to. */
export function deckOfCard(state: Workspace, cardId: string) {
  return state.decks.find(deck => deck.cards.some(card => card.id === cardId));
}

export function question(state: Workspace) {
  const s = state.session;
  const deck = s ? sessionDecks(state, s).find(d => d.cards.some(c => c.id === s.queue[s.cursor])) : undefined;
  const card = deck?.cards.find(c => c.id === s?.queue[s.cursor]);
  if (!s || s.done || !deck || !card) return null;
  const answer = card[reverse(s.direction)];
  const tally = s.tally[card.id] ?? blank();
  const options = s.mode === "learn" && !s.writing && !tally.seen
    ? choices(deck, card, s.direction, s.id + ":" + s.round) : [];
  const kind = s.mode === "review" ? "rate" : options.length ? "choice" : answer.length > 110 ? "self" : "write";
  // About one question in ten is a gold card that counts twice when answered correctly.
  const gold = hash(s.id + ":" + s.round + ":" + s.cursor) % 10 === 0;
  return { deck, card, kind, prompt: card[s.direction], answer, options, gold } as const;
}

/** The last look before an exam: how many cards an evening can take, and how many evenings at most. */
const REFRESH_PER_DAY = 40;
const REFRESH_DAYS = 4;
/** Midnight in Zurich at the start of a day, in summer and winter time. */
const midnight = (day: string) => {
  const utc = Date.parse(day + "T00:00:00Z"), summer = utc - 2 * 3_600_000;
  return dayOf(summer) === day ? summer : utc - 3_600_000;
};
const daysBefore = (day: string, count: number) => new Date(Date.parse(day + "T12:00:00Z") - count * 86_400_000).toISOString().slice(0, 10);

type Refresh = { from: number; at: number };
const plans = new WeakMap<Deck[], { from: number; to: number; cards: Map<string, Refresh> }>();
/**
 * The spacing alone knows no exam: a card learned three weeks ahead may come back only afterwards. So every card gets a
 * day right before the exam, a large set spread over a few. Worked out from the date each time, never stored: moving the
 * exam moves the refresh, and after it the normal spacing goes on.
 */
function refreshes(decks: Deck[], now: number) {
  // Asked for once per card, so the calendar only comes in when the day has changed.
  const known = plans.get(decks);
  if (known && now >= known.from && now < known.to) return known.cards;
  const today = dayOf(now);
  const cards = new Map<string, Refresh>();
  for (const deck of decks) {
    const starts = refreshDays(deck, today);
    for (const card of starts.length ? deck.cards : []) cards.set(card.id, { from: starts.at(-1)!, at: starts[hash(card.id) % starts.length] });
  }
  plans.set(decks, { from: midnight(today), to: midnight(daysBefore(today, -1)), cards });
  return cards;
}

/** The evenings before the exam on which a set is refreshed, the last one first. None without an exam ahead. */
function refreshDays(deck: Deck, today: string) {
  if (!deck.examDate || deck.examDate <= today || Number.isNaN(Date.parse(deck.examDate))) return [];
  return Array.from({ length: Math.min(REFRESH_DAYS, Math.ceil(deck.cards.length / REFRESH_PER_DAY)) }, (_, i) => midnight(daysBefore(deck.examDate!, i + 1)));
}

/** Whether a set is being refreshed for its exam today. */
export const refreshing = (deck: Deck, now: number) => now >= (refreshDays(deck, dayOf(now)).at(-1) ?? Infinity);

/** When a card comes back: by its spacing, or for the refresh before the exam if it was not seen in those days already. */
function dueOf(review: Review, refresh: Refresh | undefined) {
  const due = Date.parse(review.due);
  return refresh && due > refresh.at && review.lastReview && Date.parse(review.lastReview) < refresh.from ? refresh.at : due;
}

/** When a side of a card is next asked for in a review (`key` as in `reviews`), Infinity if it never was. */
export function dueAt(state: Workspace, key: string, now: number) {
  const review = state.reviews[key];
  return review ? dueOf(review, refreshes(state.decks, now).get(key.slice(0, key.lastIndexOf(":")))) : Infinity;
}

/** The cards of a set in the chosen selection. */
export function selectedCards(state: Workspace, deck: Deck, direction: Direction, filter: Filter) {
  if (filter === "all") return deck.cards;
  const recent = state.mistakes[reviewKey(deck.id, direction)] ?? [];
  return deck.cards.filter(card => filter === "starred" ? card.starred : recent.includes(card.id));
}

export function dueCards(state: Workspace, cards: Card[], direction: Direction, now: number) {
  return cards.flatMap(card => {
    const due = dueAt(state, reviewKey(card.id, direction), now);
    return due <= now ? [{ card, due }] : [];
  }).sort((a, b) => a.due - b.due);
}

export function reviewQueue(state: Workspace, cards: Card[], direction: Direction, now: number, dueOnly = false) {
  const due = dueCards(state, cards, direction, now).map(item => item.card);
  if (dueOnly) return due;
  // The daily limit applies per selection, so a busy set does not block the others.
  const today = dayFormatter.format(now);
  const used = cards.filter(c => state.reviews[reviewKey(c.id, direction)]?.introduced === today).length;
  const fresh = cards.filter(c => !state.reviews[reviewKey(c.id, direction)]).slice(0, Math.max(0, NEW_CARDS_PER_DAY - used));
  return [...due, ...fresh];
}

function schedule(existing: Review | undefined, id: string, grade: Grade, now: number): Review {
  const timestamp = new Date(now);
  const card = existing ? {
    ...existing, dueAt: new Date(existing.due),
    lastReviewAt: existing.lastReview ? new Date(existing.lastReview) : null,
  } : scheduler.newCard({ cardId: id, now: timestamp });
  const { dueAt, lastReviewAt, ...next } = scheduler.review({ card, grade, now: timestamp }).card;
  return {
    ...next, cardId: id, due: dueAt.toISOString(), lastReview: lastReviewAt?.toISOString() ?? null,
    introduced: existing?.introduced ?? dayFormatter.format(now),
  };
}

/** How long until a review card comes back for each grade (1 to 4), in milliseconds. Changes nothing. */
export function previewIntervals(state: Workspace, cardId: string, direction: Direction, now: number) {
  const id = reviewKey(cardId, direction), refresh = refreshes(state.decks, now).get(cardId);
  return ([1, 2, 3, 4] as Grade[]).map(grade => dueOf(schedule(state.reviews[id], id, grade, now), refresh) - now);
}

/** Undefined leaves a value as it is, null or an empty subject removes it. */
function setDetails(deck: Deck, details: Pick<Deck, "examDate" | "subject">) {
  if (details.examDate !== undefined) deck.examDate = details.examDate;
  if (details.subject !== undefined) deck.subject = details.subject || null;
}

function clearCard(state: Workspace, id: string) {
  for (const direction of ["front", "back"] as const) {
    delete state.reviews[reviewKey(id, direction)];
    delete state.progress[reviewKey(id, direction)];
  }
}

function checkBackup(state: Workspace) {
  const decks = new Set(state.decks.map(d => d.id));
  const cards = new Set(state.decks.flatMap(d => d.cards.map(c => c.id)));
  if (decks.size !== state.decks.length || cards.size !== state.decks.reduce((sum, d) => sum + d.cards.length, 0)) {
    throw new Error("Die Sicherung enthält doppelte Kennungen.");
  }
  for (const id of [...Object.keys(state.reviews), ...Object.keys(state.progress)]) {
    const [card, direction] = id.split(":");
    if (!cards.has(card) || !directionShape.safeParse(direction).success || id !== reviewKey(card, direction as Direction)) {
      throw new Error("Die Sicherung enthält einen unbekannten Kartenstand.");
    }
    if (state.reviews[id] && state.reviews[id].cardId !== id) throw new Error("Ungültiger Wiederholungsstand.");
  }
  const sessions = [state.session, ...(state.pausedSessions ?? [])].filter((s): s is Session => s !== null);
  if (new Set(sessions.map(s => s.id)).size !== sessions.length) throw new Error("Die Sicherung enthält doppelte Lernrunden.");
  for (const session of sessions) {
    const valid = new Set(sessionDecks(state, session).flatMap(d => d.cards.map(c => c.id)));
    if (!decks.has(session.deckId) || (session.mixed ?? []).some(id => !decks.has(id)) || [...session.initial, ...session.queue, ...session.mistakes, ...Object.keys(session.tally)].some(id => !valid.has(id))
      || (!session.done && session.cursor >= session.queue.length)) throw new Error("Die Sicherung enthält eine ungültige Lernrunde.");
  }
}

/** The only actions that change a set itself. All others share the card texts with the previous state. */
const EDITS_DECKS: ReadonlySet<string> = new Set(["save", "setDeckMeta", "addExample", "addCard", "star"]);
/** The set a save is about. A new one exists already when its first answer got lost on the way. */
export const savedDeckId = (action: { deckId?: string; newId?: string }) => action.deckId ?? action.newId;
/**
 * A copy that apply may change without touching the previous state. Copying every card text on every swipe made
 * large accounts stutter: entries of `reviews` and `progress` are only ever replaced, so a flat copy is enough. Of the
 * sets, only the edited one is copied.
 */
function draftOf(previous: Workspace, edited: string | undefined): Workspace {
  const { decks, reviews, progress, ...rest } = previous;
  return { ...structuredClone(rest), decks: edited ? decks.map(deck => deck.id === edited ? structuredClone(deck) : deck) : decks, reviews: { ...reviews }, progress: { ...progress } };
}

export function apply(previous: Workspace, raw: Action, now: number, order: Shuffle = shuffle): Workspace {
  const action = actionShape.parse(raw);
  const state = draftOf(previous, action.type === "save" ? savedDeckId(action) : EDITS_DECKS.has(action.type) && "deckId" in action ? action.deckId : undefined);
  if (action.type === "restore") {
    checkBackup(action.data);
    delete action.data.earlierSorts;
    return { ...action.data, lastSort: null };
  }
  if (action.type === "save") {
    const old = state.decks.find(d => d.id === savedDeckId(action));
    if (action.deckId && !old) throw new Error("Dieses Set wurde nicht gefunden.");
    // The same words again: the first answer got lost, or only the exam date or the subject is new. The cards stay as they are.
    if (old && wording(old) === wording(action)) { setDetails(old, action); return state; }
    if (old && action.base && action.base !== deckDigest(old)) {
      throw new ConflictError("Dieses Set wurde inzwischen auf einem anderen Gerät geändert. Kopiere deine Änderungen und öffne den Editor neu.");
    }
    if (!old && state.decks.length >= MAX_DECKS) throw new Error("Du hast bereits " + MAX_DECKS + " Sets.");
    // The editor does not show stars, so the stored marking wins over a possibly stale copy.
    const cards = action.cards.map(card => {
      const existing = card.id ? old?.cards.find(c => c.id === card.id) : undefined;
      return { ...card, ...(card.examples === undefined && existing?.examples !== undefined ? { examples: existing.examples } : {}),
        id: card.id ?? crypto.randomUUID(), starred: existing ? existing.starred : card.starred };
    });
    const ids = new Set(cards.map(card => card.id));
    if (ids.size !== cards.length || action.cards.some(card => card.id && !old?.cards.some(c => c.id === card.id))) {
      throw new Error("Ungültige Kartenkennung.");
    }
    if (old) {
      const changed = old.cards.filter(card => {
        const current = cards.find(c => c.id === card.id);
        return !current || current.front !== card.front || current.back !== card.back ||
          JSON.stringify([current.frontAliases, current.backAliases]) !== JSON.stringify([card.frontAliases, card.backAliases]);
      });
      changed.forEach(card => clearCard(state, card.id));
      for (const direction of ["front", "back"] as const) {
        const id = reviewKey(old.id, direction);
        if (state.mistakes[id]) state.mistakes[id] = state.mistakes[id].filter(card => !changed.some(item => item.id === card));
      }
      old.title = action.title;
      old.cards = cards;
      setDetails(old, action);
      const uses = (s: Session) => s.deckId === old.id || Boolean(s.mixed?.includes(old.id));
      if (state.session && uses(state.session) && changed.length) state.session = null;
      if (changed.length && state.pausedSessions) state.pausedSessions = state.pausedSessions.filter(s => !uses(s));
    } else {
      const created: Deck = { id: action.newId ?? crypto.randomUUID(), title: action.title, cards };
      setDetails(created, action);
      state.decks = [created, ...state.decks];
    }
    return state;
  }
  if (action.type === "cardPass") {
    const deck = state.decks.find(item => item.id === action.deckId);
    if (!deck) throw new Error("Dieses Set wurde nicht gefunden.");
    // A newer place of the same pass is on its way, see withoutOldPasses() in learning-sync.ts. Until then the last one stays.
    if (!action.order.length) return state;
    const ids = new Set(deck.cards.map(card => card.id));
    const keepKnown = (list: string[]) => list.filter(id => ids.has(id));
    const passes = state.passes ??= {};
    passes[passKey(deck.id, action.direction)] = {
      filter: action.filter, order: keepKnown(action.order), index: action.index,
      known: keepKnown(action.known), later: keepKnown(action.later), done: action.done, updated: now,
    };
    // Only the most recent passes are kept.
    const stale = Object.entries(passes).sort((a, b) => b[1].updated - a[1].updated).slice(MAX_PASSES);
    for (const [staleKey] of stale) delete passes[staleKey];
    return state;
  }
  if (action.type === "delete" || action.type === "resetDeck") {
    const old = state.decks.find(d => d.id === action.deckId);
    if (!old) throw new Error("Dieses Set wurde nicht gefunden.");
    old.cards.forEach(card => clearCard(state, card.id));
    delete state.mistakes[reviewKey(old.id, "front")];
    delete state.mistakes[reviewKey(old.id, "back")];
    if (state.passes) for (const direction of ["front", "back"] as const) delete state.passes[passKey(old.id, direction)];
    const uses = (s: Session) => s.deckId === old.id || Boolean(s.mixed?.includes(old.id));
    if (state.session && uses(state.session)) state.session = null;
    if (state.pausedSessions) state.pausedSessions = state.pausedSessions.filter(s => !uses(s));
    if (state.lastSort?.deckId === old.id) { state.lastSort = null; delete state.earlierSorts; }
    if (action.type === "delete") state.decks = state.decks.filter(d => d.id !== old.id);
    return state;
  }
  if (action.type === "setGoal") {
    state.goal = action.goal;
    return state;
  }
  if (action.type === "setDeckMeta") {
    const deck = state.decks.find(item => item.id === action.deckId);
    if (!deck) throw new Error("Dieses Set wurde nicht gefunden.");
    setDetails(deck, action);
    if (action.strict) deck.strict = true;
    else if (action.strict === false) delete deck.strict;
    return state;
  }
  if (action.type === "addExample") {
    const card = state.decks.find(item => item.id === action.deckId)?.cards.find(item => item.id === action.cardId);
    if (!card) throw new Error("Diese Karte wurde nicht gefunden.");
    const lines = (card.examples ?? "").split("\n").map(line => line.trim()).filter(Boolean);
    if (!lines.includes(action.example)) card.examples = [...lines, action.example].join("\n").slice(0, 6000);
    return state;
  }
  if (action.type === "addCard") {
    const deck = state.decks.find(item => item.id === action.deckId);
    if (!deck) throw new Error("Dieses Set wurde nicht gefunden.");
    if (deck.cards.length >= MAX_CARDS) throw new Error("Ein Set hat höchstens " + MAX_CARDS + " Karten.");
    if (!deck.cards.some(card => card.front === action.front && card.back === action.back)) {
      deck.cards.push({ id: crypto.randomUUID(), front: action.front, back: action.back, frontAliases: [], backAliases: [], starred: false });
    }
    return state;
  }
  if (action.type === "star") {
    const card = state.decks.find(item => item.id === action.deckId)?.cards.find(item => item.id === action.cardId);
    if (!card) throw new Error("Diese Karte wurde nicht gefunden.");
    card.starred = action.starred;
    return state;
  }
  if (action.type === "sortCard") {
    const deck = state.decks.find(item => item.id === action.deckId);
    if (!deck?.cards.some(card => card.id === action.cardId)) throw new Error("Diese Karte wurde nicht gefunden.");
    const id = reviewKey(action.cardId, action.direction);
    const before = state.reviews[id] ?? null;
    // «Kann ich» while browsing is a self-assessment without proof, and people overrate it. It counts like «Schwer»
    // (grade 2): the card comes back sooner than after an answer that was actually written or rated in a review.
    state.reviews[id] = schedule(state.reviews[id], id, action.known ? 2 : 1, now);
    track(state, now, { secured: before?.state !== 2 && state.reviews[id].state === 2 });
    const mistakeKey = reviewKey(deck.id, action.direction);
    const wasMistake = Boolean(state.mistakes[mistakeKey]?.includes(action.cardId));
    const mistakes = (state.mistakes[mistakeKey] ?? []).filter(cardId => cardId !== action.cardId);
    if (!action.known) mistakes.push(action.cardId);
    state.mistakes[mistakeKey] = mistakes;
    // Only extend this pass. A new pass or a different device breaks the undo chain.
    const previous = state.lastSort;
    state.earlierSorts = previous && action.sortId && previous.id === action.previousSortId
      && previous.deckId === deck.id && previous.direction === action.direction
      ? [...(state.earlierSorts ?? []).slice(-398), previous] : [];
    state.lastSort = action.sortId ? { id: action.sortId, deckId: deck.id, cardId: action.cardId, direction: action.direction,
      before, wasMistake, day: dayOf(now), after: state.reviews[id].due } : null;
    return state;
  }
  if (action.type === "undoSort") {
    const last = state.lastSort;
    if (!last || last.id !== action.sortId) throw new ConflictError("Diese Bewertung kann nicht mehr zurückgenommen werden.");
    const id = reviewKey(last.cardId, last.direction);
    // Anything that touched the card since the swipe (editing, a review) makes the snapshot stale.
    if (state.reviews[id]?.due !== last.after) throw new ConflictError("Diese Karte wurde inzwischen weiter gelernt. Die Bewertung bleibt bestehen.");
    const secured = last.before?.state !== 2 && state.reviews[id].state === 2;
    if (last.before) state.reviews[id] = last.before;
    else delete state.reviews[id];
    const mistakeKey = reviewKey(last.deckId, last.direction);
    const mistakes = (state.mistakes[mistakeKey] ?? []).filter(cardId => cardId !== last.cardId);
    if (last.wasMistake) mistakes.push(last.cardId);
    state.mistakes[mistakeKey] = mistakes;
    state.lastSort = state.earlierSorts?.pop() ?? null;
    const day = state.stats?.days[last.day ?? dayOf(now)];
    if (day) {
      day.cards = Math.max(0, day.cards - 1);
      day.points = Math.max(0, day.points - 1);
      if (secured) day.secured = Math.max(0, day.secured - 1);
    }
    return state;
  }
  if (action.type === "resumeSession") {
    if (state.session?.id === action.sessionId) return state;
    const saved = state.pausedSessions?.find(s => s.id === action.sessionId && !s.done);
    if (!saved) throw new Error("Diese Lernrunde ist nicht mehr verfügbar.");
    activateSession(state, saved);
    return state;
  }
  if (action.type === "start" || action.type === "continueLearn") {
    const finished = action.type === "continueLearn" ? state.session : null;
    if (action.type === "continueLearn" && (!finished?.done || finished.id !== action.sessionId || finished.mode !== "learn")) {
      throw new Error("Diese Lerneinheit ist nicht mehr aktuell.");
    }
    if (action.type === "continueLearn" && action.nextSessionId === action.sessionId) throw new Error("Die neue Lerneinheit braucht eine eigene ID.");
    if (action.type === "continueLearn" && action.base !== undefined && action.base !== continuationDigest(state)) {
      throw new ConflictError("Diese Lerneinheit wurde inzwischen verändert. Prüfe die lokal gespeicherte Fortsetzung.");
    }
    const config = action.type === "start" ? action : finished!;
    const deck = state.decks.find(d => d.id === config.deckId);
    if (!deck) throw new Error("Dieses Set wurde nicht gefunden.");
    const built = action.type === "start" ? action.round : undefined;
    if (built && (state.session?.id === built.id || state.pausedSessions?.some(s => s.id === built.id))) throw new Error("Die neue Lernrunde braucht eine eigene ID.");
    let cards = finished
      ? deck.cards.filter(c => finished.initial.includes(c.id) && finished.tally[c.id]?.streak < 2)
      : selectedCards(state, deck, config.direction, config.filter);
    // A mixed review interleaves the due cards of several sets, so the answer is not given away by the set it sits in.
    const mixed = action.type === "start" && action.mode === "review" && action.mixed?.length
      ? [...new Set(action.mixed)].filter(id => id !== deck.id && state.decks.some(d => d.id === id)) : undefined;
    if (built) {
      const known = new Map([deck, ...(mixed ?? []).map(id => state.decks.find(d => d.id === id)!)].flatMap(item => item.cards.map(card => [card.id, card] as const)));
      cards = [...new Set(built.cards)].flatMap(id => known.get(id) ?? []);
      if (cards.length !== built.cards.length || (built.base && built.base !== roundDigest(state, { ...config, queue: built.cards }))) throw new ConflictError("Diese Karten wurden inzwischen bearbeitet. Prüfe die lokal gespeicherte Lernrunde.");
    } else if (action.type === "start" && action.mode === "review" && mixed?.length) {
      cards = order([deck, ...mixed.map(id => state.decks.find(d => d.id === id)!)]
        .flatMap(item => reviewQueue(state, item.cards, action.direction, now, action.dueOnly))).slice(0, 400);
      // A saved session holds at most MAX_CARDS. The remaining due cards stay available for the next round.
    } else if (action.type === "start" && action.mode === "review") cards = reviewQueue(state, cards, action.direction, now, action.dueOnly);
    else if (action.type === "start" && action.mode === "learn") {
      cards = order(cards).filter(c => learnable(state, c.id, action.direction)).slice(0, LEARN_UNIT);
    } else cards = order(cards);
    const initial = cards.map(c => c.id);
    const tally = Object.fromEntries(cards.map(c => [c.id, config.mode === "learn"
      ? stage(state, reviewKey(c.id, config.direction)) : blank()]));
    const queue = config.mode === "learn" && !built ? initial.filter(id => tally[id].streak < 2) : initial;
    const mixedDecks = action.type === "start" ? mixed : finished?.mixed;
    activateSession(state, { id: built?.id ?? (action.type === "continueLearn" && action.nextSessionId || crypto.randomUUID()), deckId: deck.id, ...(mixedDecks?.length ? { mixed: mixedDecks } : {}), mode: config.mode,
      direction: config.direction, filter: config.filter, writing: config.writing, initial, queue, tally,
      cursor: 0, round: 1, done: !queue.length, correct: 0, mistakes: [], combo: 0, best: 0,
      ...(action.type === "start" && action.dueOnly ? { dueOnly: true } : {}) });
    return state;
  }
  const s = state.session;
  const q = question(state);
  if (!s || !q || s.id !== action.sessionId || s.cursor !== action.cursor) throw new Error("Diese Frage wurde bereits bearbeitet.");
  if (action.type === "rate") {
    if (s.mode !== "review") throw new Error("Diese Bewertung gehört zur Wiederholung.");
    const id = reviewKey(q.card.id, s.direction);
    const before = state.reviews[id]?.state;
    state.reviews[id] = schedule(state.reviews[id], id, action.grade, now);
    const correct = action.grade >= 3;
    s.combo = correct ? (s.combo ?? 0) + 1 : 0;
    s.best = Math.max(s.best ?? 0, s.combo);
    track(state, now, { points: correct && q.gold ? 2 : 1, correct, secured: before !== 2 && state.reviews[id].state === 2 });
  } else {
    if (s.mode === "review" || action.round !== s.round) throw new Error("Diese Frage wurde bereits bearbeitet.");
    // An empty answer is «Weiss ich nicht»: allowed for every kind of question, and wrong.
    // Another device may have added the fourth card meanwhile: what was typed here stays a typed answer and never blocks the journal.
    const chosen = q.kind === "choice" && (action.answer === "" || q.options.includes(action.answer));
    const correct = action.self ?? (action.answer !== "" && (chosen ? matches(q.card, s.direction, action.answer) : accepts(q.deck, q.card, s.direction, action.answer)));
    if (correct) s.correct += 1;
    else if (!s.mistakes.includes(q.card.id)) s.mistakes.push(q.card.id);
    s.combo = correct ? (s.combo ?? 0) + 1 : 0;
    s.best = Math.max(s.best ?? 0, s.combo);
    let secured = false;
    const id = reviewKey(q.card.id, s.direction);
    if (s.mode === "learn") {
      const tally = s.tally[q.card.id];
      tally.seen = true;
      tally.missed = !correct;
      const before = tally.streak;
      if (!correct) tally.streak = 0;
      else if (!chosen) tally.streak = Math.min(2, tally.streak + 1);
      state.progress[id] = tally;
      secured = before < 2 && tally.streak === 2;
      // Two written answers bring a card into the spaced repetition schedule, also one that was swiped away or forgotten
      // before.
      if (secured) for (let i = 0; i < 2 && state.reviews[id]?.state !== 2; i++) state.reviews[id] = schedule(state.reviews[id], id, 3, now);
    }
    // Forgotten is forgotten, wherever it shows: a miss brings the card back soon. A right answer while cramming moves
    // nothing, because a card repeated within minutes would look safer than it is.
    if (!correct && state.reviews[id]?.state === 2) state.reviews[id] = schedule(state.reviews[id], id, 1, now);
    track(state, now, { points: correct && q.gold ? 2 : 1, correct, secured });
    const mistakeKey = reviewKey(deckOfCard(state, q.card.id)?.id ?? s.deckId, s.direction);
    const recent = state.mistakes[mistakeKey] ?? [];
    state.mistakes[mistakeKey] = correct ? recent.filter(id => id !== q.card.id)
      : [...new Set([...recent, q.card.id])];
  }
  s.cursor += 1;
  if (s.cursor >= s.queue.length) {
    if (s.mode === "learn") {
      const pending = s.initial.filter(id => s.tally[id].streak < 2);
      if (pending.length && s.round < MAX_LEARN_ROUNDS) {
        s.queue = order(pending);
        s.cursor = 0;
        s.round += 1;
        return state;
      }
    }
    s.done = true;
  }
  return state;
}

/**
 * Switching activities preserves the exact unfinished round, including question order and cursor. One per set, the last:
 * «Weitermachen» offers no other, and the ones left behind used to take up half of an account.
 */
function activateSession(state: Workspace, next: Session) {
  const open = [...(state.session ? [state.session] : []), ...(state.pausedSessions ?? [])].filter(s => s.id !== next.id && !s.done);
  const sets = new Set<string>();
  state.pausedSessions = open.filter(s => !sets.has(s.deckId) && sets.add(s.deckId));
  state.session = next;
}
