import { HISTORY_DAYS, DEFAULT_GOAL, LEARN_UNIT, dayOf, dueAt, dueCards, lapsed, secure, type Day, type Deck, type Direction, type Workspace } from "./learning.ts";
import { MISSED_DAYS } from "./mascot.ts";
import { plural } from "./plural.ts";

const DAY = 86_400_000;
/** Cards that sit, needed for each subject level. Level 1 starts at zero. */
export const LEVELS = [0, 10, 25, 50, 90, 140, 200, 280, 380, 500];

export function goalOf(state: Workspace) {
  return state.goal ?? DEFAULT_GOAL;
}

export function dayStats(state: Workspace, key: string): Day {
  return state.stats?.days[key] ?? { cards: 0, points: 0, correct: 0, secured: 0, ms: 0 };
}

function shift(key: string, days: number) {
  return new Date(Date.parse(key + "T12:00:00Z") + days * DAY).toISOString().slice(0, 10);
}

/** Monday-based week number, enough to allow one rest day per calendar week. */
function weekOf(key: string) {
  const date = new Date(key + "T12:00:00Z");
  return Math.floor((date.getTime() / DAY + 3) / 7);
}

/** Days since the last learned card, 0 as long as there is something from today or yesterday or nothing was ever learned. */
export function daysAway(state: Workspace, now: number) {
  const last = Object.entries(state.stats?.days ?? {}).reduce((latest, [key, day]) => day.points > 0 && key > latest ? key : latest, "");
  const days = last ? Math.round((Date.parse(dayOf(now) + "T12:00:00Z") - Date.parse(last + "T12:00:00Z")) / DAY) : 0;
  return days > 1 ? days : 0;
}

export type Streak = { days: number; todayDone: boolean; atRisk: boolean; restDays: string[] };

/**
 * Consecutive days with the goal reached. One missed day per calendar week is covered by a rest day,
 * so a single slip does not wipe out weeks of work. Today only counts once it is reached.
 */
export function streakOf(reached: (key: string) => boolean, now: number): Streak {
  const today = dayOf(now);
  const todayDone = reached(today);
  let key = todayDone ? today : shift(today, -1);
  let days = 0;
  const restDays: string[] = [];
  const usedWeeks = new Set<number>();
  for (let i = 0; i < HISTORY_DAYS; i += 1) {
    if (reached(key)) days += 1;
    else {
      const week = weekOf(key);
      // A rest day only bridges a gap between learning days.
      if (usedWeeks.has(week) || !reached(shift(key, -1)) || days === 0 && key !== shift(today, -1)) break;
      usedWeeks.add(week);
      restDays.push(key);
    }
    key = shift(key, -1);
  }
  return { days, todayDone, atRisk: !todayDone && days > 0, restDays };
}

export function streak(state: Workspace, now: number) {
  const goal = goalOf(state);
  return streakOf(key => dayStats(state, key).points >= goal, now);
}

/** Days on which both partners reached their own goal. */
export function sharedStreak(a: Workspace, b: Workspace, now: number) {
  const goalA = goalOf(a);
  const goalB = goalOf(b);
  return streakOf(key => dayStats(a, key).points >= goalA && dayStats(b, key).points >= goalB, now);
}

export function week(state: Workspace, now: number) {
  const today = dayOf(now);
  const weekday = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7;
  const monday = shift(today, -weekday);
  const goal = goalOf(state);
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = shift(monday, i);
    const stats = dayStats(state, key > today ? "" : key);
    return { key, cards: stats.cards, points: stats.points, reached: stats.points >= goal };
  });
  const sum = (from: number, field: keyof Day) =>
    Array.from({ length: 7 }, (_, i) => {
      const key = shift(monday, from + i);
      return key <= today ? dayStats(state, key)[field] ?? 0 : 0;
    }).reduce((a, b) => a + b, 0);
  return {
    days, cards: sum(0, "cards"), secured: sum(0, "secured"), correct: sum(0, "correct"),
    minutes: Math.round(sum(0, "ms") / 60_000), previousCards: sum(-7, "cards"),
    graded: sum(0, "graded"), gradedCorrect: sum(0, "gradedCorrect"),
  };
}

export type CalendarDay = { key: string; points: number; share: number; reached: boolean; rest: boolean; today: boolean; future: boolean };

/** The last weeks as full Monday to Sunday rows, this week last. A rest day keeps the streak and is marked as such. */
export function calendar(state: Workspace, now: number, weeks = 5): CalendarDay[] {
  const today = dayOf(now);
  const weekday = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7;
  const first = shift(today, -weekday - (weeks - 1) * 7);
  const goal = goalOf(state);
  const rest = new Set(streak(state, now).restDays);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const key = shift(first, i);
    const points = key > today ? 0 : dayStats(state, key).points;
    return { key, points, share: Math.min(1, points / goal), reached: points >= goal, rest: rest.has(key), today: key === today, future: key > today };
  });
}

export type Level = { subject: string; secure: number; level: number; toNext: number | null; progress: number };

/** Cards of a set that sit in at least one direction. The one rule for tiles, profile, statistics and levels. */
export function sitting(state: Workspace, deck: Deck) {
  const ids = securedIds(state);
  return deck.cards.reduce((sum, card) => sum + Number(ids.has(card.id)), 0);
}

const secured = new WeakMap<Workspace["reviews"], { progress: Workspace["progress"]; ids: Set<string> }>();
/** Cards that sit in at least one direction. Collected once per learning state, because tiles, badges and levels all ask; states never change in place. */
function securedIds({ reviews, progress }: Workspace) {
  const known = secured.get(reviews);
  if (known?.progress === progress) return known.ids;
  const ids = new Set<string>();
  const add = (key: string) => ids.add(key.slice(0, key.lastIndexOf(":")));
  for (const key in reviews) if (reviews[key].state === 2) add(key);
  for (const key in progress) if (progress[key].streak === 2 && !lapsed(reviews[key])) add(key);
  secured.set(reviews, { progress, ids });
  return ids;
}

/** Whether anything about the cards of a set has been learned yet; only then it can start over. */
export function hasLearning(state: Workspace, deck: Deck) {
  return deck.cards.some(card => (["front", "back"] as const).some(side => state.reviews[card.id + ":" + side] || state.progress[card.id + ":" + side]));
}

export function levels(state: Workspace): Level[] {
  const subjects = new Map<string, number>();
  for (const deck of state.decks) {
    if (!deck.subject) continue;
    subjects.set(deck.subject, (subjects.get(deck.subject) ?? 0) + sitting(state, deck));
  }
  return [...subjects].map(([subject, sits]) => {
    const index = LEVELS.findLastIndex(min => sits >= min);
    const next = LEVELS[index + 1];
    const progress = next === undefined ? 1 : (sits - LEVELS[index]) / (next - LEVELS[index]);
    return { subject, secure: sits, level: index + 1, toNext: next === undefined ? null : next - sits, progress };
  }).sort((a, b) => b.secure - a.secure);
}

export function openCards(state: Workspace, deck: Deck, direction: Direction = "front") {
  return deck.cards.filter(card => !secure(state, card.id, direction));
}

/**
 * How many open cards a day it takes to have everything sitting by the exam: the open cards spread over the days
 * left, the exam day itself not counted. Null without an upcoming exam or when nothing is open.
 */
export function examPace(state: Workspace, deck: Deck, now: number) {
  const days = examIn(deck, now);
  const open = openCards(state, deck).length;
  if (days === null || days <= 0 || !open) return null;
  return { days, open, perDay: Math.ceil(open / days) };
}

/** Home keeps undated topics, but an exam stops being open on its Zurich calendar day. */
export function homeDecks(state: Workspace, now: number) {
  const today = dayOf(now);
  return state.decks.filter(deck => !deck.examDate || deck.examDate > today);
}

export type DueSet = { deck: Deck; side: Direction; count: number; oldest: number };
/** Home and the tiles at a glance: what is due where, and when the next card comes back. Looks at every card of the account. */
export function overview(state: Workspace | undefined, now: number) {
  const dueByDeck = new Map<string, number>();
  if (!state) return { decks: [] as Deck[], dueSets: [] as DueSet[], dueCount: 0, dueByDeck, nextReview: Infinity };
  const due = state.decks.flatMap(deck => (["front", "back"] as const).flatMap((side): DueSet[] => {
    const cards = dueCards(state, deck.cards, side, now);
    return cards.length ? [{ deck, side, count: cards.length, oldest: cards[0].due }] : [];
  })).sort((a, b) => a.oldest - b.oldest);
  for (const item of due) dueByDeck.set(item.deck.id, (dueByDeck.get(item.deck.id) ?? 0) + item.count);
  const decks = homeDecks(state, now);
  const onHome = new Set(decks.map(deck => deck.id));
  const cardsOnHome = new Set(decks.flatMap(deck => deck.cards.map(card => card.id)));
  const dueSets = due.filter(item => onHome.has(item.deck.id));
  const nextReview = Object.keys(state.reviews).reduce((next, key) => {
    if (!cardsOnHome.has(key.split(":")[0])) return next;
    const at = dueAt(state, key, now);
    return at > now ? Math.min(next, at) : next;
  }, Infinity);
  return { decks, dueSets, dueCount: dueSets.reduce((total, item) => total + item.count, 0), dueByDeck, nextReview };
}

/** When each set was last used: card passes and reviews count. Sets nobody has opened yet are missing. */
export function lastUsed(state: Workspace, decks = state.decks) {
  const owner = new Map<string, string>();
  decks.forEach(deck => deck.cards.forEach(card => owner.set(card.id, deck.id)));
  const used = new Map<string, number>();
  const touch = (deckId: string | undefined, at: number) => { if (deckId && at > (used.get(deckId) ?? 0)) used.set(deckId, at); };
  Object.entries(state.passes ?? {}).forEach(([key, pass]) => touch(key.split(":")[0], pass.updated));
  Object.entries(state.reviews).forEach(([key, review]) => { if (review.lastReview) touch(owner.get(key.split(":")[0]), Date.parse(review.lastReview)); });
  return used;
}

/** The sets used last; unused sets follow, newest first. */
export function recentDecks(state: Workspace, count = 3, decks = state.decks) {
  const used = lastUsed(state, decks);
  return decks.map((deck, index) => ({ deck, at: used.get(deck.id) ?? -index - 1 }))
    .sort((a, b) => b.at - a.at).slice(0, count).map(item => item.deck);
}

const UNUSED_DAYS = 60;
/** What could go when space or speed runs out: not used for two months and no exam ahead, longest first. A set nobody ever learned counts from its exam; without one its age is unknown, so it stays out. */
export function unusedDecks(state: Workspace, now: number) {
  const used = lastUsed(state);
  return state.decks.filter(deck => !deck.examDate || deck.examDate < dayOf(now))
    .map(deck => ({ deck, at: used.get(deck.id) ?? (deck.examDate ? Date.parse(deck.examDate + "T12:00:00Z") : now) }))
    .filter(item => now - item.at > UNUSED_DAYS * DAY).sort((a, b) => a.at - b.at);
}

/** Days until the exam (0 = today), or null without a date or once it has passed. */
export function examIn(deck: Deck, now: number) {
  if (!deck.examDate) return null;
  const days = Math.round((Date.parse(deck.examDate + "T12:00:00Z") - Date.parse(dayOf(now) + "T12:00:00Z")) / DAY);
  return days >= 0 ? days : null;
}

/** The exam in words, for every page that names it. */
export const examLabel = (days: number) => days === 0 ? "Prüfung heute" : days === 1 ? "Prüfung morgen" : "Prüfung in " + days + " Tagen";

const zurich = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", ...options });
const timeOf = zurich({ hour: "2-digit", minute: "2-digit" }), weekdayOf = zurich({ weekday: "long" }), dateOf = zurich({ day: "numeric", month: "long" });

/** When the next card comes back, as one would say it. A time only helps today; cards refreshed before an exam come at midnight. */
export function nextReviewLabel(at: number, now: number) {
  const days = Math.round((Date.parse(dayOf(at) + "T12:00:00Z") - Date.parse(dayOf(now) + "T12:00:00Z")) / DAY);
  return days <= 0 ? "heute um " + timeOf.format(at) : days === 1 ? "morgen" : days < 7 ? "am " + weekdayOf.format(at) : "am " + dateOf.format(at);
}

/** Learning time in words: 48 min, 1 h 12 min. */
export const learningTime = (minutes: number) => minutes < 60 ? minutes + " min" : Math.floor(minutes / 60) + " h" + (minutes % 60 ? " " + minutes % 60 + " min" : "");

export type Step =
  | { kind: "resume"; deckId: string; label: string; detail: string }
  | { kind: "review"; deckId: string; direction: Direction; count: number; label: string; detail: string }
  | { kind: "learn"; deckId: string; count: number; label: string; detail: string }
  | { kind: "cram"; deckId: string; direction: Direction; count: number; label: string; detail: string }
  | { kind: "done"; label: string; detail: string };

/** About how long that many cards take, in minutes. */
export const reviewMinutes = (cards: number) => Math.max(1, Math.round(cards * 0.3));

/**
 * The most useful next thing to do, so a finished unit never ends in a dead end:
 * open round, due reviews, an exam that is close, the set in focus, shaky cards, then any open set.
 */
export function nextStep(state: Workspace, now: number, focusDeckId?: string, decks = state.decks): Step {
  const session = state.session;
  const title = (id: string) => decks.find(deck => deck.id === id)?.title ?? "";
  if (session && !session.done && decks.some(deck => deck.id === session.deckId)) return { kind: "resume", deckId: session.deckId, label: "Runde in " + title(session.deckId) + " fortsetzen", detail: "Du bist mitten in einer Runde" };

  const due = decks.flatMap(deck => (["front", "back"] as const).map(direction => ({ deck, direction, count: dueCards(state, deck.cards, direction, now).length })))
    .filter(item => item.count > 0).sort((a, b) => b.count - a.count)[0];
  if (due) return { kind: "review", deckId: due.deck.id, direction: due.direction, count: due.count,
    label: plural(due.count, "fällige Karte", "fällige Karten") + " in " + due.deck.title, detail: "Etwa " + plural(reviewMinutes(due.count), "Minute", "Minuten") };

  const exam = decks.map(deck => ({ deck, days: examIn(deck, now), open: openCards(state, deck).length }))
    .filter(item => item.days !== null && item.days <= 14 && item.open > 0).sort((a, b) => a.days! - b.days!)[0];
  if (exam) return { kind: "learn", deckId: exam.deck.id, count: Math.min(LEARN_UNIT, exam.open),
    label: "Für die Prüfung: " + exam.deck.title, detail: (exam.days === 0 ? "Prüfung heute" : "Noch " + plural(exam.days!, "Tag", "Tage")) + " · " + plural(exam.open, "Karte", "Karten") + " offen" };

  const focus = decks.find(deck => deck.id === (focusDeckId ?? session?.deckId));
  const ordered = focus ? [focus, ...decks.filter(deck => deck !== focus)] : decks;
  const ahead = ordered.map(deck => ({ deck, open: openCards(state, deck).length }))
    .find(item => item.open > 0);
  if (focus) {
    const shaky = (state.mistakes[focus.id + ":front"] ?? []).length;
    if (ahead?.deck === focus) return { kind: "learn", deckId: focus.id, count: Math.min(LEARN_UNIT, ahead.open),
      label: "Nächste Einheit " + focus.title, detail: plural(Math.min(LEARN_UNIT, ahead.open), "Karte", "Karten") + " · etwa " + plural(reviewMinutes(LEARN_UNIT * 3), "Minute", "Minuten") };
    if (shaky) return { kind: "cram", deckId: focus.id, direction: "front", count: shaky, label: plural(shaky, "wacklige Karte", "wacklige Karten") + " pauken", detail: focus.title };
  }
  if (ahead) return { kind: "learn", deckId: ahead.deck.id, count: Math.min(LEARN_UNIT, ahead.open),
    label: "Weiter mit " + ahead.deck.title, detail: plural(ahead.open, "Karte", "Karten") + " noch nicht sicher" };
  return { kind: "done", label: "Alles erledigt", detail: "Alle Karten sitzen. Die nächsten kommen, wenn sie fällig sind." };
}

const hourFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", hourCycle: "h23" });

/** The hour in Zurich. */
export const hourOf = (now: number) => Number(hourFormatter.format(now));

/** The greeting on Home, by the clock in Zurich. */
export function dayGreeting(now: number) {
  const hour = hourOf(now);
  return hour >= 5 && hour < 11 ? "Guten Morgen" : hour >= 11 && hour < 17 ? "Guten Tag" : hour >= 17 && hour < 23 ? "Guten Abend" : "Hallo";
}

/** One sentence about today below the greeting: what is left, or that it is done. */
export function dayNote(state: Workspace, now: number) {
  const left = goalOf(state) - dayStats(state, dayOf(now)).points;
  const current = streak(state, now);
  if (!state.decks.length) return "Schön, dass du da bist.";
  if (daysAway(state, now) >= MISSED_DAYS) return "Kalo hat dich vermisst.";
  if (left <= 0) return current.days > 1 ? "Tagesziel erreicht, " + current.days + " Tage in Folge." : "Tagesziel erreicht.";
  const points = plural(left, "Punkt", "Punkte");
  if (current.atRisk) return "Noch " + points + " für Tag " + (current.days + 1) + " deines Streaks.";
  return dayStats(state, dayOf(now)).points > 0 ? "Noch " + points + " bis zum Tagesziel." : "Was lernst du heute?";
}
