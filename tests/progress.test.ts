import assert from "node:assert/strict";
import test from "node:test";
import { apply as applyShuffled, dayOf, empty, question, type Action, type Workspace } from "../lib/learning.ts";
import { applyTracked, badgeDay, badges, newBadge, records } from "../lib/badges.ts";
import { filterSets, matchesCard } from "../lib/sets.ts";
import { calendar, dayGreeting, dayNote, daysAway, examIn, examLabel, examPace, hasLearning, homeDecks, learningTime, levels, recentDecks, nextReviewLabel, nextStep, streak, streakOf, week, sitting, unusedDecks } from "../lib/progress.ts";

const keep = <T,>(items: T[]) => items;
const apply = (state: Workspace, action: Action, time: number) => applyShuffled(state, action, time, keep);
const now = Date.parse("2026-11-04T10:00:00+01:00"); // a Wednesday
const DAY = 86_400_000;
const day = (offset: number) => dayOf(now + offset * DAY);

function deck(state: Workspace, title: string, count = 10) {
  return apply(state, { type: "save", title, cards: Array.from({ length: count }, (_, i) => ({ front: title + " " + i, back: "Antwort " + i })) }, now);
}

test("Jede bearbeitete Karte zählt fürs Tagesziel, Wischen ohne Unterschied", () => {
  let s = deck(empty(), "A");
  const d = s.decks[0];
  s = apply(s, { type: "sortCard", deckId: d.id, cardId: d.cards[0].id, direction: "front", known: true }, now);
  s = apply(s, { type: "sortCard", deckId: d.id, cardId: d.cards[1].id, direction: "front", known: false }, now + 30_000);
  const today = s.stats!.days[dayOf(now)];
  assert.equal(today.cards, 2);
  assert.deepEqual([hasLearning(s, d), hasLearning(deck(empty(), "B"), deck(empty(), "B").decks[0])], [true, false]);
  assert.equal(today.points, 2);
  assert.equal(today.ms, 30_000, "kurze Pausen zählen als Lernzeit");
  s = apply(s, { type: "sortCard", deckId: d.id, cardId: d.cards[2].id, direction: "front", known: true }, now + 40 * 60_000);
  assert.equal(s.stats!.days[dayOf(now)].ms, 30_000, "lange Pausen zählen nicht");
});

test("Combo und Goldkarten gibt es nur für richtige Antworten", () => {
  let s = deck(empty(), "A", 40);
  s = apply(s, { type: "start", deckId: s.decks[0].id, mode: "cram", direction: "front", filter: "all" }, now);
  let goldCorrect = 0;
  let goldSeen = 0;
  for (let i = 0; i < 40; i += 1) {
    const q = question(s)!;
    const wrong = i === 5;
    if (q.gold) goldSeen += 1;
    if (q.gold && !wrong) goldCorrect += 1;
    s = apply(s, { type: "answer", sessionId: s.session!.id, cursor: s.session!.cursor, round: s.session!.round, answer: wrong ? "falsch" : q.answer }, now);
    if (i === 4) assert.equal(s.session!.combo, 5);
    if (i === 5) assert.equal(s.session!.combo, 0);
  }
  assert.equal(s.session!.best, 34);
  assert.ok(goldSeen >= 1 && goldSeen <= 10, "etwa jede zehnte Frage ist golden: " + goldSeen);
  assert.equal(s.stats!.days[dayOf(now)].points, 40 + goldCorrect);
  assert.equal(s.stats!.days[dayOf(now)].correct, 39);
});

test("Serie zählt Tage mit erreichtem Ziel und überbrückt einen Ruhetag pro Woche", () => {
  const reached = (keys: string[]) => (key: string) => keys.includes(key);
  assert.deepEqual(streakOf(reached([day(0), day(-1), day(-2)]), now).days, 3);
  const pending = streakOf(reached([day(-1), day(-2)]), now);
  assert.equal(pending.days, 2);
  assert.equal(pending.atRisk, true, "heute fehlt noch");
  const rest = streakOf(reached([day(0), day(-2), day(-3)]), now);
  assert.equal(rest.days, 3);
  assert.deepEqual(rest.restDays, [day(-1)]);
  // Gaps on Tuesday (this week), Sunday and Friday (both last week): the second gap last week ends it.
  assert.equal(streakOf(reached([day(0), day(-2), day(-4), day(-6)]), now).days, 3, "zwei Lücken in derselben Woche beenden die Serie");
  assert.equal(streakOf(reached([day(0), day(-3)]), now).days, 1, "zwei Tage hintereinander verpasst");
  assert.equal(streakOf(reached([]), now).days, 0);
});

test("Tagesziel, Woche und Serie aus echten Aktionen", () => {
  let s = apply(deck(empty(), "A", 30), { type: "setGoal", goal: 5 }, now);
  const d = s.decks[0];
  for (const [offset, count] of [[-1, 6], [0, 5]] as const) {
    for (let i = 0; i < count; i += 1) {
      s = apply(s, { type: "sortCard", deckId: d.id, cardId: d.cards[i + (offset + 1) * 10].id, direction: "front", known: true }, now + offset * DAY + i * 1000);
    }
  }
  assert.equal(streak(s, now).days, 2);
  const summary = week(s, now);
  assert.equal(summary.cards, 11);
  assert.deepEqual(summary.days.slice(1, 3).map(item => item.reached), [true, true]);
});

test("Diese Woche ist Montag bis Sonntag in Zürich, Karten und Punkte bleiben getrennt", () => {
  const s = empty();
  s.stats = { days: Object.fromEntries(Array.from({ length: 14 }, (_, i) => [day(i - 9), { cards: 2, points: 3, correct: 1, secured: 0, ms: 60_000 }])) };
  const summary = week(s, now);
  assert.deepEqual(summary.days.map(item => item.key), Array.from({ length: 7 }, (_, i) => day(i - 2)));
  assert.equal(summary.cards, 6, "nur Montag bis heute, keine Daten aus der Zukunft");
  assert.equal(summary.days[2].cards, 2);
  assert.equal(summary.days[2].points, 3);
  assert.equal(summary.previousCards, 14);
  assert.equal(summary.minutes, 3, "Lernzeit nur von dieser Woche");
  const sunday = week(s, Date.parse("2026-11-01T23:30:00Z")); // Montag in Zürich
  assert.equal(sunday.days[0].key, "2026-11-02");
});

test("Prüfung und Lernzeit in Worten", () => {
  assert.deepEqual([0, 1, 9].map(examLabel), ["Prüfung heute", "Prüfung morgen", "Prüfung in 9 Tagen"]);
  assert.deepEqual([1, 59, 60, 72, 121].map(learningTime), ["1 min", "59 min", "1 h", "1 h 12 min", "2 h 1 min"]);
});

test("Nächste Wiederholung in Worten, Mitternacht zählt zum neuen Tag", () => {
  const at = (text: string) => nextReviewLabel(Date.parse(text), now);
  assert.equal(at("2026-11-04T21:40:00+01:00"), "heute um 21:40");
  assert.equal(at("2026-11-05T00:00:00+01:00"), "morgen");
  assert.equal(at("2026-11-08T00:00:00+01:00"), "am Sonntag");
  assert.equal(at("2026-11-11T09:00:00+01:00"), "am 11. November", "ab einer Woche mit Datum, sonst wäre der Tag doppeldeutig");
});

test("Trefferquote zählt beantwortete Fragen, nicht das Durchblättern oder Wischen", () => {
  let s = deck(empty(), "A", 3);
  const d = s.decks[0];
  s = apply(s, { type: "sortCard", deckId: d.id, cardId: d.cards[0].id, direction: "front", known: true }, now);
  s = apply(s, { type: "start", deckId: d.id, mode: "cram", direction: "front", filter: "all" }, now);
  for (const answer of ["Antwort 0", "falsch"]) s = apply(s, { type: "answer", sessionId: s.session!.id, cursor: s.session!.cursor, round: 1, answer }, now);
  assert.equal(week(s, now).graded, 2);
  assert.equal(week(s, now).gradedCorrect, 1);
});

test("Später übertragene Bewertungen setzen den Zeitanker nicht zurück und verdoppeln keine Lernzeit", () => {
  let s = deck(empty(), "A", 2); const d = s.decks[0];
  const rate = (index: number, offset: number) => { s = apply(s, { type: "sortCard", deckId: d.id, cardId: d.cards[index].id, direction: "front", known: true }, now + offset); };
  rate(0, 0); rate(0, 59_000); rate(0, 60_000);
  rate(1, 1000); // ein altes Ereignis von einem anderen Gerät
  rate(0, 61_000);
  assert.equal(s.stats!.days[day(0)].ms, 61_000);
});

test("Stufen pro Fach und Prüfungs-Countdown", () => {
  let s = deck(deck(empty(), "Konten", 12), "Bilanz", 4);
  const [bilanz, konten] = s.decks;
  s = apply(s, { type: "setDeckMeta", deckId: bilanz.id, subject: "Rechnungswesen", examDate: day(6) }, now);
  s = apply(s, { type: "setDeckMeta", deckId: konten.id, subject: "Rechnungswesen" }, now);
  for (const card of [...bilanz.cards, ...konten.cards]) s.progress[card.id + ":front"] = { seen: true, streak: 2, missed: false };
  const [level] = levels(s);
  assert.equal(level.subject, "Rechnungswesen");
  assert.equal(level.secure, 16);
  assert.equal(level.level, 2);
  assert.equal(level.toNext, 9);
  assert.equal(examIn(s.decks[0], now), 6);
  assert.equal(examIn({ ...s.decks[0], examDate: day(-1) }, now), null);
});

test("Der nächste Schritt führt nie in eine Sackgasse", () => {
  let s = deck(deck(empty(), "Englisch", 10), "Recht", 10);
  const [recht, englisch] = s.decks;
  assert.equal(nextStep(s, now, englisch.id).kind, "learn");
  assert.equal((nextStep(s, now, englisch.id) as { deckId: string }).deckId, englisch.id, "das Set im Fokus zuerst");
  s = apply(s, { type: "setDeckMeta", deckId: recht.id, examDate: day(3) }, now);
  assert.equal((nextStep(s, now, englisch.id) as { deckId: string }).deckId, recht.id, "eine nahe Prüfung geht vor");
  s = apply(s, { type: "sortCard", deckId: englisch.id, cardId: englisch.cards[0].id, direction: "front", known: false }, now);
  const later = Date.parse(s.reviews[englisch.cards[0].id + ":front"].due);
  assert.equal(nextStep(s, later, englisch.id).kind, "review", "fällige Karten zuerst");
  s = apply(s, { type: "start", deckId: englisch.id, mode: "cram", direction: "front", filter: "all" }, later);
  assert.equal(nextStep(s, later).kind, "resume");
});

test("Zuletzt zeigt die zuletzt geübten Sets, danach die neusten", () => {
  let s = deck(deck(deck(deck(empty(), "A", 3), "B", 3), "C", 3), "D", 3);
  const a = s.decks.find(item => item.title === "A")!;
  const b = s.decks.find(item => item.title === "B")!;
  s = apply(s, { type: "sortCard", deckId: a.id, cardId: a.cards[0].id, direction: "front", known: true }, now);
  s = apply(s, { type: "sortCard", deckId: b.id, cardId: b.cards[0].id, direction: "front", known: true }, now + 1000);
  assert.deepEqual(recentDecks(s).map(item => item.title), ["B", "A", "D"]);
});

test("Home zeigt nur künftige Prüfungen und Themen ohne Datum, ohne alte Sets zu ändern", () => {
  const s = deck(deck(deck(deck(empty(), "Gestern", 1), "Heute", 1), "Morgen", 1), "Ohne Datum", 1);
  s.decks.find(d => d.title === "Gestern")!.examDate = day(-1);
  s.decks.find(d => d.title === "Heute")!.examDate = day(0);
  s.decks.find(d => d.title === "Morgen")!.examDate = day(1);
  const before = structuredClone(s);
  assert.deepEqual(homeDecks(s, now).map(d => d.title), ["Ohne Datum", "Morgen"]);
  assert.deepEqual(s, before, "das Profil und der Lernstand behalten sämtliche Themen");
  const tomorrow = s.decks.find(d => d.title === "Morgen")!;
  assert.equal(homeDecks(s, now + DAY).includes(tomorrow), false);
  tomorrow.examDate = day(3);
  assert.equal(homeDecks(s, now + DAY).includes(tomorrow), true, "ein neuer Prüfungstermin aktiviert das Thema wieder");
});

test("Die Prüfung verschwindet um Mitternacht in Zürich, nicht erst nach dem UTC-Tag", () => {
  const s = deck(empty(), "Prüfung", 1);
  s.decks[0].examDate = "2026-11-24";
  assert.equal(homeDecks(s, Date.parse("2026-11-23T22:59:59Z")).length, 1);
  assert.equal(homeDecks(s, Date.parse("2026-11-23T23:00:00Z")).length, 0);
  s.decks[0].examDate = "2026-07-01";
  assert.equal(homeDecks(s, Date.parse("2026-06-30T21:59:59Z")).length, 1);
  assert.equal(homeDecks(s, Date.parse("2026-06-30T22:00:00Z")).length, 0);
});

test("Home empfiehlt weder eine alte offene Runde noch fällige Karten einer abgeschlossenen Prüfung", () => {
  let s = deck(deck(empty(), "Kommende Prüfung", 2), "Alte Prüfung", 2);
  const [old, upcoming] = s.decks;
  old.examDate = day(-1); upcoming.examDate = day(2);
  s = apply(s, { type: "sortCard", deckId: old.id, cardId: old.cards[0].id, direction: "front", known: false }, now);
  s = apply(s, { type: "start", deckId: old.id, mode: "learn", direction: "front", filter: "all" }, now);
  const later = now + 3_600_000;
  const active = homeDecks(s, later);
  const step = nextStep(s, later, old.id, active);
  assert.equal(step.kind, "learn");
  assert.equal("deckId" in step && step.deckId, upcoming.id);
  assert.equal(nextStep(s, later, old.id).kind, "resume", "im Profil bleibt die alte Runde manuell erreichbar");
  assert.equal(nextStep(s, later, undefined, []).kind, "done");
  assert.deepEqual(recentDecks(s, 3, active).map(d => d.id), [upcoming.id], "alte zuletzt geübte Sets verdrängen keine offenen Prüfungen");
});

test("Tagespensum bis zur Prüfung verteilt offene Karten auf die verbleibenden Tage", () => {
  let s = deck(empty(), "Bilanz", 10);
  const d = s.decks[0];
  assert.equal(examPace(s, d, now), null, "ohne Datum kein Pensum");
  s = apply(s, { type: "setDeckMeta", deckId: d.id, examDate: day(4) }, now);
  assert.deepEqual(examPace(s, s.decks[0], now), { days: 4, open: 10, perDay: 3 });
  s = apply(s, { type: "setDeckMeta", deckId: d.id, examDate: day(0) }, now);
  assert.equal(examPace(s, s.decks[0], now), null, "am Prüfungstag kein Pensum mehr");
});

test("Abzeichen folgen dem Lernstand und gehen nie verloren", () => {
  const s = deck(empty(), "A", 12);
  const learned: Workspace = { ...s, progress: Object.fromEntries(s.decks[0].cards.slice(0, 10).map(card => [card.id + ":front", { seen: true, streak: 2, missed: false }])) };
  assert.equal(newBadge(s, learned, now)?.at, 10);
  assert.equal(newBadge(learned, learned, now), undefined, "nur einmal melden");
  const kept: Workspace = { ...s, records: records(learned, now) };
  assert.deepEqual(badges(kept, now).filter(badge => badge.earned).map(badge => badge.at), [10], "bleibt nach dem Neustart eines Sets");
});

test("Begrüssung und Satz zum Tag", () => {
  const at = (time: string) => dayGreeting(Date.parse("2026-11-04T" + time + ":00+01:00"));
  assert.deepEqual([at("07:00"), at("12:00"), at("19:00"), at("00:30")], ["Guten Morgen", "Guten Tag", "Guten Abend", "Hallo"]);
  const s = deck(empty(), "A", 30);
  assert.equal(dayNote(s, now), "Was lernst du heute?");
  const withDays = (days: Record<string, number>): Workspace => ({ ...s, stats: { days: Object.fromEntries(Object.entries(days).map(([key, points]) => [key, { cards: points, points, correct: 0, secured: 0, ms: 0 }])) } });
  assert.equal(dayNote(withDays({ [day(0)]: 19 }), now), "Noch 1 Punkt bis zum Tagesziel.");
  assert.equal(dayNote(withDays({ [day(-1)]: 20, [day(0)]: 5 }), now), "Noch 15 Punkte für Tag 2 deines Streaks.");
  assert.equal(dayNote(withDays({ [day(-1)]: 20, [day(0)]: 20 }), now), "Tagesziel erreicht, 2 Tage in Folge.");
  const away = (days: Record<string, number>) => daysAway(withDays(days), now);
  assert.deepEqual([daysAway(s, now), away({ [day(0)]: 1 }), away({ [day(-1)]: 5 }), away({ [day(-2)]: 5 }), away({ [day(-9)]: 5, [day(-4)]: 1, [day(-1)]: 0 })], [0, 0, 0, 2, 4], "zählt seit der letzten Karte, nie gelernt zählt nicht");
  assert.equal(dayNote(withDays({ [day(-3)]: 20 }), now), "Kalo hat dich vermisst.");
  assert.equal(dayNote(withDays({ [day(-3)]: 20, [day(0)]: 1 }), now), "Noch 19 Punkte bis zum Tagesziel.", "eine Karte genügt");
});

test("Sets-Tab: Suche in Titel, Fach und Karten, Reihenfolge nach Name, Prüfung und Stand", () => {
  let s = deck(deck(deck(empty(), "Zins"), "Aufsatz 10"), "Aufsatz 2");
  const id = (title: string) => s.decks.find(item => item.title === title)!.id;
  s = apply(s, { type: "setDeckMeta", deckId: id("Zins"), subject: "W&G", examDate: day(9) }, now);
  s = apply(s, { type: "setDeckMeta", deckId: id("Aufsatz 2"), examDate: day(3) }, now);
  const titles = (options: Partial<Parameters<typeof filterSets>[1]>) => filterSets(s, { search: "", subject: null, order: "title", ...options }, now).map(item => item.title);
  assert.deepEqual(titles({}), ["Aufsatz 2", "Aufsatz 10", "Zins"], "Zahlen im Namen zählen als Zahlen");
  assert.deepEqual(titles({ order: "exam" }), ["Aufsatz 2", "Zins", "Aufsatz 10"], "ohne Termin zuletzt");
  assert.deepEqual(titles({ search: " w&g " }), ["Zins"]);
  assert.deepEqual(titles({ search: "aufsatz 10 3" }), ["Aufsatz 10"], "findet auch Karten");
  assert.deepEqual(titles({ subject: "W&G" }), ["Zins"]);
  assert.deepEqual(titles({ search: "gibt es nicht" }), []);
  assert.equal(s.decks.length, 3, "das Sortieren lässt das Konto unberührt");
  const card = { ...s.decks[0].cards[0], front: "Zinseszins", back: "compound interest", examples: "Im zweiten Jahr" };
  assert.deepEqual(["", " ZINS ", "Interest", "zweiten", "Bruch"].map(text => matchesCard(card, text)), [true, true, true, true, false], "Suche im Set liest auch die Beispiele");
});

test("Lernkalender: fünf ganze Wochen ab Montag, Anteil am Ziel, Zukunft leer", () => {
  let s = deck(empty(), "A");
  const d = s.decks[0];
  for (const card of d.cards.slice(0, 5)) s = apply(s, { type: "sortCard", deckId: d.id, cardId: card.id, direction: "front", known: true }, now);
  const days = calendar(s, now);
  assert.equal(days.length, 35);
  assert.equal(new Date(days[0].key + "T12:00:00Z").getUTCDay(), 1, "beginnt am Montag");
  const today = days.find(item => item.today)!;
  assert.equal(today.key, day(0));
  assert.equal(today.points, 5);
  assert.ok(today.share > 0 && today.share < 1 && !today.reached);
  assert.deepEqual(days.slice(-4).map(item => [item.future, item.points]), Array(4).fill([true, 0]), "Mittwoch: vier Tage kommen noch");
});

test("Abzeichen: auch die erste Aktion eines alten Kontos verliert keinen Bestwert", () => {
  let s = deck(empty(), "A", 12);
  const d = s.decks[0];
  for (const time of [now - 9 * DAY, now - 5 * DAY, now - DAY]) for (const card of d.cards) s = apply(s, { type: "sortCard", deckId: d.id, cardId: card.id, direction: "front", known: true }, time);
  const best = records(s, now).cards;
  assert.ok(best > 0 && !s.records, "altes Konto ohne gespeicherte Bestwerte");
  assert.equal(applyTracked(s, { type: "delete", deckId: d.id }, now).records!.cards, best);
});

test("Abzeichen: der Tag wird gemerkt, bleibt stehen und geht bei alten Streaks aus dem Verlauf hervor", () => {
  let s = deck(empty(), "A", 12);
  const d = s.decks[0];
  const ten = { kind: "cards", at: 10 } as const, three = { kind: "streak", at: 3 } as const;
  for (const time of [now - 9 * DAY, now - 5 * DAY, now - DAY]) for (const card of d.cards) s = applyTracked(s, { type: "sortCard", deckId: d.id, cardId: card.id, direction: "front", known: true }, time);
  const earned = badgeDay(s, ten);
  assert.ok(earned, "zehn Karten sitzen");
  assert.equal(badgeDay(applyTracked(s, { type: "delete", deckId: d.id }, now), ten), earned, "auch ohne das Set");
  assert.equal(badgeDay(s, three), null);
  const old: Workspace = { ...empty(), stats: { days: Object.fromEntries([-6, -5, -4, -3].map(at => [day(at), { cards: 20, points: 20, correct: 20, secured: 0, ms: 0 }])) } };
  assert.equal(badgeDay(old, three), day(-4), "der dritte Tag in Folge");
  assert.equal(badgeDay({ ...s, records: { cards: 12, streak: 0 } }, ten), null, "bei alten Karten-Abzeichen ist der Tag nicht bekannt");
});

test("Die gemerkte Anzahl sitzender Karten folgt jeder Änderung", () => {
  let s = deck(empty(), "A", 3);
  const d = s.decks[0];
  assert.equal(sitting(s, d), 0);
  for (let i = 0; i < 3; i += 1) s = apply(s, { type: "sortCard", deckId: d.id, cardId: d.cards[0].id, direction: "front", known: true }, now + i * 3 * DAY);
  assert.equal(sitting(s, s.decks[0]), 1);
  assert.equal(sitting(apply(s, { type: "resetDeck", deckId: d.id }, now), s.decks[0]), 0);
  assert.equal(sitting(s, s.decks[0]), 1);
});

test("Zum Aufräumen kommen nur Sets, die lange niemand gebraucht hat und die keine Prüfung mehr vor sich haben", () => {
  let s = empty();
  for (const title of ["Neu", "Alt", "Älter", "Alt mit Prüfung", "Nie gelernt", "Nie gelernt, Prüfung vorbei"]) s = deck(s, title, 2);
  const by = (title: string) => s.decks.find(item => item.title === title)!;
  const learn = (title: string, days: number) => { s = apply(s, { type: "sortCard", deckId: by(title).id, cardId: by(title).cards[0].id, direction: "front", known: true }, now - days * DAY); };
  learn("Älter", 120); learn("Alt", 80); learn("Alt mit Prüfung", 80); learn("Neu", 10);
  s = apply(s, { type: "setDeckMeta", deckId: by("Alt mit Prüfung").id, examDate: day(5) }, now);
  s = apply(s, { type: "setDeckMeta", deckId: by("Nie gelernt, Prüfung vorbei").id, examDate: day(-90) }, now);
  assert.deepEqual(unusedDecks(s, now).map(item => item.deck.title), ["Älter", "Nie gelernt, Prüfung vorbei", "Alt"]);
});

test("Eine Sicherung bringt frühere Bestwerte und das ursprüngliche Abzeichendatum mit", () => {
  const backup = { ...empty(), records: { cards: 100, streak: 7, dates: { cards10: day(-10), streak7: day(-3) } } };
  const current = { ...empty(), records: { cards: 50, streak: 14, dates: { cards10: day(-5), streak14: day(-2) } } };
  const restored = applyTracked(current, { type: "restore", data: backup }, now);
  assert.deepEqual(restored.records, { cards: 100, streak: 14, dates: { cards10: day(-10), streak7: day(-3), streak14: day(-2) } });
});

test("Ein Streak wächst auch nach einem halben Jahr weiter", () => {
  const start = Date.parse("2026-12-22T12:00:00Z"), day = 86_400_000;
  let state = apply(empty(), { type: "save", title: "Lang", cards: Array.from({ length: 5 }, (_, i) => ({ front: "F" + i, back: "A" + i })) }, start);
  state = apply(state, { type: "setGoal", goal: 5 }, start);
  const deck = state.decks[0];
  for (let i = 0; i < 230; i++) for (const card of deck.cards) state = apply(state, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: true }, start + i * day);
  assert.equal(streak(state, start + 229 * day).days, 230);
});
