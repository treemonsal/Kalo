import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { accepts, apply as applyShuffled, cardLearningDigest, choices, deckDigest, dueAt, dueCards, empty, guessSeparator, learnable, matches, mixRest, previewIntervals, parseImport, question, readText, reviewQueue, secure, type Action, type Workspace } from "../lib/learning.ts";

// Keeps the deck order so the scenarios below stay readable. Shuffling has its own test.
const keep = <T,>(items: T[]) => items;
const apply = (state: Workspace, action: Action, time: number) => applyShuffled(state, action, time, keep);

const now = Date.parse("2026-11-03T14:00:00+01:00");
function setup(count = 4) {
  const cards = Array.from({ length: count }, (_, i) => ({
    front: "Frage " + i,
    back: "Antwort " + i,
    backAliases: i ? [] : ["Richtig"],
  }));
  const state = apply(empty(), { type: "save", title: "Test", cards }, now);
  return { state, deck: state.decks[0] };
}
function submit(state: Workspace, answer: string, self?: boolean) {
  const current = state.session!;
  return apply(state, { type: "answer", sessionId: current.id, cursor: current.cursor, round: current.round, answer, self }, now);
}

test("Beispiele sind separate Hilfe und werden in keiner Lernrichtung zur Frage oder Antwort", () => {
  const state = apply(empty(), { type: "save", title: "Beispiele", cards: [{ front: "west", back: "Westen", examples: "The sun sets in the west.\nEin zweites Beispiel." }] }, now);
  const deck = state.decks[0], card = deck.cards[0];
  for (const direction of ["front", "back"] as const) {
    const started = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction, filter: "all" }, now);
    const q = question(started)!;
    assert.equal(q.prompt, card[direction]);
    assert.equal(q.answer, card[direction === "front" ? "back" : "front"]);
    assert.equal(q.card.examples, card.examples);
    assert.equal(matches(card, direction, card.examples!), false);
  }
  const restored = apply(empty(), { type: "restore", data: JSON.parse(JSON.stringify(state)) }, now);
  assert.equal(restored.decks[0].cards[0].examples, card.examples);
});

test("Beispieländerungen erhalten Runden, Wiederholungsplan und Bewertungen", () => {
  let state = apply(empty(), { type: "save", title: "Beispiele", cards: [{ front: "A", back: "B", examples: "Altes Beispiel" }] }, now);
  const deck = state.decks[0], card = deck.cards[0];
  state = apply(state, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: false }, now);
  state = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "back", filter: "all" }, now);
  const before = structuredClone(state);
  const updated = apply(state, { type: "save", deckId: deck.id, title: deck.title, base: deckDigest(state.decks[0]), cards: [{ ...card, examples: "Neues Beispiel" }] }, now + 1000);
  assert.equal(updated.decks[0].cards[0].examples, "Neues Beispiel");
  for (const key of ["session", "pausedSessions", "reviews", "progress", "mistakes", "lastSort", "stats", "passes"] as const) assert.deepEqual(updated[key], before[key]);
  assert.notEqual(deckDigest(updated.decks[0]), deckDigest(before.decks[0]));
  assert.equal(cardLearningDigest(updated.decks[0].cards[0]), cardLearningDigest(card));
  assert.throws(() => apply(updated, { type: "save", deckId: deck.id, title: deck.title, base: deckDigest(before.decks[0]), cards: [card] }, now), /inzwischen/);
});

test("Alte Speicheranfragen löschen keine Beispiele; leeres Beispiel wird bewusst entfernt", () => {
  const state = apply(empty(), { type: "save", title: "Beispiele", cards: [{ front: "A", back: "B", examples: "Hilfstext" }] }, now);
  const deck = state.decks[0], card = deck.cards[0];
  const legacy = { id: card.id, front: card.front, back: card.back };
  const kept = apply(state, { type: "save", deckId: deck.id, title: "Neuer Titel", cards: [legacy] }, now);
  assert.equal(kept.decks[0].cards[0].examples, "Hilfstext");
  const cleared = apply(kept, { type: "save", deckId: deck.id, title: deck.title, cards: [{ ...legacy, examples: "" }] }, now);
  assert.equal(cleared.decks[0].cards[0].examples, "");
  assert.equal(deckDigest({ title: deck.title, cards: [{ ...card, examples: "" }] }), deckDigest({ title: deck.title, cards: [{ ...card, examples: undefined }] }));
  assert.throws(() => apply(state, { type: "save", deckId: deck.id, title: deck.title, cards: [{ ...card, examples: "x".repeat(6001) }] }, now));
});

test("unterbrochene Runden bleiben nach Wechsel und Sicherung an derselben Frage", () => {
  const { state, deck } = setup();
  let s = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now);
  s = submit(s, deck.cards[0].back);
  const paused = structuredClone(s.session);
  s = apply(s, { type: "start", deckId: deck.id, mode: "cram", direction: "back", filter: "all" }, now);
  const second = structuredClone(s.session);
  assert.ok(s.pausedSessions?.some(item => item.id === paused?.id));
  s = apply(empty(), { type: "restore", data: JSON.parse(JSON.stringify(s)) }, now);
  s = apply(s, { type: "resumeSession", sessionId: paused!.id }, now);
  assert.deepEqual(s.session, paused);
  assert.equal(question(s)?.prompt, "Frage 1");
  assert.ok(s.pausedSessions?.some(item => item.id === second?.id));
  assert.equal(s.pausedSessions?.some(item => item.id === paused?.id), false);
});

test("gezieltes Fortsetzen speichert die aktive Runde und verwirft keine Bewertung", () => {
  const { state, deck } = setup();
  let s = apply(state, { type: "start", deckId: deck.id, mode: "cram", direction: "front", filter: "all" }, now);
  s = submit(s, deck.cards[0].back);
  const id = s.session!.id;
  s = apply(s, { type: "start", deckId: deck.id, mode: "learn", direction: "back", filter: "all" }, now);
  const progress = structuredClone(s.progress);
  s = apply(s, { type: "resumeSession", sessionId: id }, now);
  assert.equal(s.session?.cursor, 1);
  assert.equal(s.session?.correct, 1);
  assert.deepEqual(s.progress, progress);
  assert.throws(() => apply(s, { type: "resumeSession", sessionId: crypto.randomUUID() }, now));
});

test("Setänderungen und Löschen entfernen nur die betroffenen unterbrochenen Runden", () => {
  const { state, deck } = setup();
  let s = apply(state, { type: "start", deckId: deck.id, mode: "cram", direction: "front", filter: "all" }, now);
  s = apply(s, { type: "start", deckId: deck.id, mode: "learn", direction: "back", filter: "all" }, now);
  const edited = apply(s, { type: "save", deckId: deck.id, title: deck.title, cards: deck.cards.map((c, i) => ({ ...c, back: i ? c.back : "Neu" })) }, now);
  assert.equal(edited.pausedSessions?.length, 0);
  const deleted = apply(s, { type: "delete", deckId: deck.id }, now);
  assert.equal(deleted.pausedSessions?.length, 0);
  assert.doesNotThrow(() => apply(empty(), { type: "restore", data: deleted }, now));
});

test("importiert eine vorhandene Quizlet Datei und meldet kaputte Zeilen", () => {
  const text = process.env.KALO_QUIZLET_FIXTURE
    ? readFileSync(process.env.KALO_QUIZLET_FIXTURE, "utf8")
    : Array.from({ length: 12 }, (_, i) => "Frage " + i + "\tAntwort " + i).join("\n");
  const parsed = parseImport(text);
  assert.ok(parsed.cards.length > 10);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parseImport("Frage\tAntwort\r\nFehler").errors[0], 2);
});

test("Auswahl allein zählt nicht als freier Abruf, Fehler erscheinen erneut", () => {
  const { state, deck } = setup();
  let s = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now);
  assert.equal(question(s)?.kind, "choice");
  assert.equal(choices(deck, deck.cards[0], "front").length, 4);
  for (const card of deck.cards) s = submit(s, card.back);
  assert.equal(s.session?.round, 2);
  assert.equal(question(s)?.kind, "write");
  s = submit(s, "Falsch");
  for (const card of deck.cards.slice(1)) s = submit(s, card.back);
  s = submit(s, " richtig ");
  for (const card of deck.cards.slice(1)) s = submit(s, card.back);
  assert.equal(question(s)?.card.id, deck.cards[0].id);
  s = submit(s, "Richtig");
  assert.equal(s.session?.done, true);
});

test("Lernen endet nach vier Runden und offene Karten können weitergeübt werden", () => {
  const { state, deck } = setup(2);
  const start = { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "mistakes" } as const;
  let s = apply(state, { ...start, mode: "cram", filter: "all" }, now);
  s = submit(submit(s, "Falsch"), "Falsch");
  s = apply(s, start, now);
  s = submit(s, deck.cards[0].back);
  s = submit(s, "Falsch");
  s = submit(s, deck.cards[0].back);
  s = submit(s, "Falsch");
  s = submit(s, "Falsch");
  assert.equal(s.session?.round, 4);
  s = submit(s, deck.cards[1].back);
  assert.equal(s.session?.done, true);
  assert.equal(question(s), null);

  assert.equal(s.mistakes[deck.id + ":front"].length, 0);
  const continuation = { type: "continueLearn", sessionId: s.session!.id } as const;
  s = apply(s, continuation, now);
  assert.throws(() => apply(s, continuation, now));
  assert.deepEqual(s.session?.queue, [deck.cards[1].id]);
  s = submit(s, deck.cards[1].back);
  assert.equal(s.session?.done, true);
});

test("kleine Sets und umgekehrte Richtung funktionieren", () => {
  const { state, deck } = setup(1);
  const s = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "back", filter: "all" }, now);
  assert.equal(question(s)?.kind, "write");
  assert.equal(question(s)?.prompt, "Antwort 0");
  assert.equal(submit(s, "Frage 0").session?.round, 2);
});

test("Pauken ändert keine Fälligkeit, Bewertungen gelten einmal und neue Karten sind begrenzt", () => {
  const { state, deck } = setup(12);
  let s = apply(state, { type: "start", deckId: deck.id, mode: "review", direction: "front", filter: "all" }, now);
  assert.equal(s.session?.queue.length, 10);
  const action = { type: "rate", sessionId: s.session!.id, cursor: 0, grade: 3 } as const;
  s = apply(s, action, now);
  assert.throws(() => apply(s, action, now));
  const due = Object.values(s.reviews)[0].due;
  assert.ok(Date.parse(due) > now);
  const saved = JSON.stringify(s.reviews);
  s = apply(s, { type: "start", deckId: deck.id, mode: "cram", direction: "front", filter: "all" }, now);
  s = submit(s, "Antwort 0");
  assert.equal(JSON.stringify(s.reviews), saved);
  s = apply(s, { type: "start", deckId: deck.id, mode: "review", direction: "front", filter: "all" }, Date.parse(due));
  assert.equal(question(s)?.card.id, deck.cards[0].id);
});

test("Von jedem Set bleibt nur die letzte offene Runde liegen", () => {
  let s = apply(apply(empty(), { type: "save", title: "A", cards: [{ front: "a", back: "b" }, { front: "c", back: "d" }] } as Action, now), { type: "save", title: "B", cards: [{ front: "e", back: "f" }, { front: "g", back: "h" }] } as Action, now);
  const [b, a] = s.decks;
  for (let i = 0; i < 6; i += 1) for (const deck of [a, b]) for (const mode of ["learn", "cram"] as const) s = apply(s, { type: "start", deckId: deck.id, mode, direction: "front", filter: "all", writing: false }, now + i);
  assert.equal(s.session!.mode, "cram");
  assert.deepEqual(s.pausedSessions!.map(item => [item.deckId, item.mode]), [[b.id, "learn"], [a.id, "cram"]]);
});

test("Wiederholungsstand und offene Runde überstehen eine JSON Sicherung", () => {
  const { state, deck } = setup(2);
  let s = apply(state, { type: "start", deckId: deck.id, mode: "review", direction: "front", filter: "all" }, now);
  s = apply(s, { type: "rate", sessionId: s.session!.id, cursor: 0, grade: 1 }, now);
  const restored = apply(empty(), { type: "restore", data: JSON.parse(JSON.stringify(s)) }, now);
  assert.deepEqual(restored, s);
  assert.equal(question(restored)?.card.id, deck.cards[1].id);
});

test("The import recognises what separates the columns", () => {
  assert.equal(guessSeparator("\n  \nHund;dog\nKatze;cat"), ";");
  assert.equal(guessSeparator("Hund,dog\r\nKatze,cat"), ",");
  assert.equal(guessSeparator("Hund, der;dog"), ";", "a comma inside a semicolon list belongs to the text");
  assert.equal(guessSeparator("Hund; Katze\tdog, cat"), "\t");
  assert.equal(guessSeparator("nur ein Wort"), "\t");
});

test("CSV importiert zitierte Trennzeichen, doppelte Anführungszeichen und Zeilenumbrüche", () => {
  const result = parseImport('"Begriff; Teil";"Eine ""Definition""\nmit zweiter Zeile"\r\nUnvollständig\r\nNeu;Antwort', ";");
  assert.deepEqual(result.cards.map(card => [card.front, card.back]), [
    ["Begriff; Teil", 'Eine "Definition"\nmit zweiter Zeile'], ["Neu", "Antwort"],
  ]);
  assert.deepEqual(result.errors, [3]);
});

test("Schnelle Wiederholung startet nur fällige Karten der gewählten Richtung", () => {
  const { state, deck } = setup(2);
  const start = { type: "start", deckId: deck.id, mode: "review", direction: "back", filter: "all" } as const;
  let next = apply(state, start, now);
  next = apply(next, { type: "rate", sessionId: next.session!.id, cursor: 0, grade: 1 }, now);
  const due = Date.parse(Object.values(next.reviews)[0].due);
  assert.equal(apply(next, { ...start, dueOnly: true }, now).session?.queue.length, 0);
  assert.equal(apply(next, { ...start, direction: "front", dueOnly: true }, due).session?.queue.length, 0);
  assert.deepEqual(apply(next, { ...start, dueOnly: true }, due).session?.queue, [deck.cards[0].id]);
});

test("Wischbewertungen planen Karten und aktualisieren die Fehlerliste", () => {
  const { state, deck } = setup(1);
  const id = deck.cards[0].id;
  const action = { type: "sortCard", deckId: deck.id, cardId: id, direction: "front" } as const;
  const missed = apply(state, { ...action, known: false }, now);
  const known = apply(state, { ...action, known: true }, now);
  assert.deepEqual(missed.mistakes[deck.id + ":front"], [id]);
  assert.deepEqual(known.mistakes[deck.id + ":front"], []);
  assert.ok(Date.parse(missed.reviews[id + ":front"].due) < Date.parse(known.reviews[id + ":front"].due));
});

test("Lernen mischt die Karten und die Antwortpositionen wechseln pro Runde", () => {
  const { state, deck } = setup(8);
  const reversed = <T,>(items: T[]) => [...items].reverse();
  const s = applyShuffled(state, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now, reversed);
  assert.equal(s.session?.queue[0], deck.cards.at(-1)!.id);
  const positions = new Set(Array.from({ length: 12 }, (_, round) =>
    choices(deck, deck.cards[0], "front", "runde-" + round).indexOf(deck.cards[0].back)));
  assert.ok(positions.size > 1);
  assert.deepEqual(new Set(choices(deck, deck.cards[0], "front", "a")), new Set(choices(deck, deck.cards[0], "front", "b")));
});

test("Das Tageslimit für neue Karten gilt pro Set", () => {
  let s = apply(empty(), { type: "save", title: "A", cards: Array.from({ length: 12 }, (_, i) => ({ front: "a" + i, back: "b" + i })) }, now);
  s = apply(s, { type: "save", title: "B", cards: Array.from({ length: 12 }, (_, i) => ({ front: "c" + i, back: "d" + i })) }, now);
  const [b, a] = s.decks;
  for (const card of a.cards.slice(0, 10)) s = apply(s, { type: "sortCard", deckId: a.id, cardId: card.id, direction: "front", known: true }, now);
  assert.equal(reviewQueue(s, a.cards, "front", now).filter(card => !s.reviews[card.id + ":front"]).length, 0);
  assert.equal(reviewQueue(s, b.cards, "front", now).length, 10);
});

test("Sicher gelernte Karten kommen in die Wiederholungsplanung", () => {
  const { state, deck } = setup(1);
  let s = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now);
  s = submit(s, deck.cards[0].back);
  assert.equal(s.reviews[deck.cards[0].id + ":front"], undefined);
  s = submit(s, deck.cards[0].back);
  assert.equal(s.session?.done, true);
  assert.ok(Date.parse(s.reviews[deck.cards[0].id + ":front"].due) > now);
});

test("Markieren behält den Lernstand, ein veralteter Editor wird abgelehnt", () => {
  const { state, deck } = setup(2);
  const card = deck.cards[0];
  let s = apply(state, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: true }, now);
  const base = deckDigest(s.decks[0]);
  s = apply(s, { type: "star", deckId: deck.id, cardId: card.id, starred: true }, now);
  assert.equal(s.decks[0].cards[0].starred, true);
  assert.ok(s.reviews[card.id + ":front"]);
  assert.equal(deckDigest(s.decks[0]), base);
  const edit = { type: "save", deckId: deck.id, title: "Neu", base, cards: deck.cards } as const;
  s = apply(s, edit, now);
  assert.equal(s.decks[0].cards[0].starred, true, "der Editor überschreibt keine Markierung");
  assert.throws(() => apply(s, { ...edit, title: "Nochmals neu" }, now), /anderen Gerät/);
});

test("Speichern nach einer verlorenen Antwort: nichts doppelt, kein falscher Konflikt, Lernstand bleibt", () => {
  const { state, deck } = setup(2);
  const base = deckDigest(deck);
  const edit: Action = { type: "save", deckId: deck.id, title: "Neu", base, cards: deck.cards.map((card, i) => ({ ...card, back: i ? card.back : "Geändert" })) };
  let s = apply(state, edit, now);
  s = apply(s, { type: "sortCard", deckId: deck.id, cardId: deck.cards[0].id, direction: "front", known: true }, now);
  const again = apply(s, edit, now);
  assert.deepEqual(again.decks, s.decks);
  assert.ok(again.reviews[deck.cards[0].id + ":front"], "der zweite Versuch setzt nichts zurück");

  const newId = crypto.randomUUID();
  const create: Action = { type: "save", newId, title: "Frisch", examDate: "2027-01-07", subject: "Mathe", cards: [{ front: "a", back: "b" }] };
  const first = apply(state, create, now);
  assert.equal(first.decks[0].id, newId);
  assert.deepEqual([first.decks[0].examDate, first.decks[0].subject], ["2027-01-07", "Mathe"]);
  assert.deepEqual(apply(first, create, now).decks, first.decks, "dieselbe Karte, dieselben Kennungen");
  const more = apply(first, { ...create, cards: [{ front: "a", back: "b" }, { front: "c", back: "d" }] }, now);
  assert.equal(more.decks.length, first.decks.length, "weitergeschrieben statt doppelt angelegt");
  assert.equal(more.decks[0].cards.length, 2);
  assert.equal(first.decks[0].cards.length, 1, "der vorherige Stand bleibt unberührt");
});

test("Der Editor überschreibt Datum und Fach nur, wenn er sie mitschickt", () => {
  const { state, deck } = setup(1);
  const s = apply(state, { type: "setDeckMeta", deckId: deck.id, examDate: "2027-01-07", subject: "Mathe" }, now);
  const edit = { type: "save", deckId: deck.id, title: "Umbenannt", base: deckDigest(deck), cards: deck.cards } as const;
  const kept = apply(s, edit, now).decks[0];
  assert.deepEqual([kept.title, kept.examDate, kept.subject], ["Umbenannt", "2027-01-07", "Mathe"]);
  const cleared = apply(s, { ...edit, examDate: null, subject: "" }, now).decks[0];
  assert.deepEqual([cleared.examDate, cleared.subject], [null, null]);
  const onlyDate = apply(s, { ...edit, title: deck.title, examDate: "2027-02-01" }, now).decks[0];
  assert.deepEqual([onlyDate.examDate, onlyDate.subject, onlyDate.cards], ["2027-02-01", "Mathe", s.decks[0].cards]);
});

test("Rückgängig nimmt genau die letzte Wischbewertung zurück", () => {
  const { state, deck } = setup(3);
  const [a, b] = deck.cards;
  const swipe = (s: Workspace, cardId: string, known: boolean, sortId: string) =>
    apply(s, { type: "sortCard", deckId: deck.id, cardId, direction: "front", known, sortId }, now);
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  let s = swipe(state, a.id, false, first);
  const afterFirst = structuredClone(s);
  s = swipe(s, b.id, false, second);
  assert.throws(() => apply(s, { type: "undoSort", sortId: first }, now), /nicht mehr/);
  s = apply(s, { type: "undoSort", sortId: second }, now);
  assert.deepEqual(s.reviews, afterFirst.reviews, "die Bewertung von B ist weg, A bleibt");
  assert.deepEqual(s.mistakes[deck.id + ":front"], [a.id]);
  assert.equal(s.lastSort, null);
  assert.throws(() => apply(s, { type: "undoSort", sortId: second }, now), "zweimal zurücknehmen geht nicht");
});

test("Rückgängig stellt einen früheren Stand und die Fehlerliste wieder her", () => {
  const { state, deck } = setup(1);
  const card = deck.cards[0];
  let s = apply(state, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: false }, now);
  const before = structuredClone(s.reviews[card.id + ":front"]);
  const sortId = crypto.randomUUID();
  s = apply(s, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: true, sortId }, now + 60_000);
  assert.deepEqual(s.mistakes[deck.id + ":front"], []);
  s = apply(s, { type: "undoSort", sortId }, now + 61_000);
  assert.deepEqual(s.reviews[card.id + ":front"], before);
  assert.deepEqual(s.mistakes[deck.id + ":front"], [card.id]);
});

test("Rückgängig ist gesperrt, wenn die Karte danach weiter gelernt wurde", () => {
  const { state, deck } = setup(1);
  const sortId = crypto.randomUUID();
  let s = apply(state, { type: "sortCard", deckId: deck.id, cardId: deck.cards[0].id, direction: "front", known: false, sortId }, now);
  const later = Date.parse(s.reviews[deck.cards[0].id + ":front"].due);
  s = apply(s, { type: "start", deckId: deck.id, mode: "review", direction: "front", filter: "all", dueOnly: true }, later);
  s = apply(s, { type: "rate", sessionId: s.session!.id, cursor: 0, grade: 3 }, later);
  assert.throws(() => apply(s, { type: "undoSort", sortId }, later), /weiter gelernt/);
  const edited = apply(apply(state, { type: "sortCard", deckId: deck.id, cardId: deck.cards[0].id, direction: "front", known: true, sortId }, now),
    { type: "save", deckId: deck.id, title: "Test", cards: [{ ...deck.cards[0], back: "Neu" }] }, now);
  assert.throws(() => apply(edited, { type: "undoSort", sortId }, now), /weiter gelernt/);
});

test("Eine Lerneinheit umfasst höchstens acht offene Karten", () => {
  const { state, deck } = setup(12);
  let s = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now);
  assert.equal(s.session?.initial.length, 8);
  const unit = new Set(s.session!.initial);
  for (const id of unit) s.progress[id + ":front"] = { seen: true, streak: 2, missed: false };
  s = apply(s, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now);
  assert.equal(s.session?.initial.length, 4);
  assert.ok(s.session!.initial.every(id => !unit.has(id)), "die nächste Einheit nimmt nur offene Karten");
  for (const id of s.session!.initial) s.progress[id + ":front"] = { seen: true, streak: 2, missed: false };
  s = apply(s, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now);
  assert.equal(s.session?.done, true);
  assert.equal(s.session?.initial.length, 0);
});

test("Der Kartenmodus merkt sich Reihenfolge, Position und Bewertungen pro Set", () => {
  const { state, deck } = setup(5);
  const ids = deck.cards.map(card => card.id);
  const pass = (order: string[]): Action => ({ type: "cardPass", deckId: deck.id, direction: "front", filter: "all", order, index: 2,
    known: [ids[4]], later: [ids[3]], done: false });
  let s = apply(state, pass([...ids].reverse()), now);
  assert.deepEqual(s.passes![deck.id + ":front"].order, [...ids].reverse());
  assert.equal(s.passes![deck.id + ":front"].index, 2);
  assert.deepEqual(s.passes![deck.id + ":front"].later, [ids[3]]);
  const cleaned = apply(s, pass([...ids, crypto.randomUUID()]), now);
  assert.equal(cleaned.passes![deck.id + ":front"].order.length, 5, "unbekannte Karten fallen weg");
  s = apply(s, { type: "delete", deckId: deck.id }, now);
  assert.equal(s.passes![deck.id + ":front"], undefined, "mit dem Set verschwindet auch der Durchgang");
});

test("Falsche Antworten passen zur Frageart, die richtige ist nicht an der Form erkennbar", () => {
  const cards = [
    { front: "Welche drei Elemente müssen bei einer Stelle zusammenpassen?", back: "Aufgaben, Kompetenzen und Verantwortung." },
    { front: "Welche drei Ebenen hat ein Unternehmen?", back: "Strategie, Struktur und Kultur." },
    { front: "Welche drei Märkte gibt es?", back: "Beschaffung, Absatz und Kapital." },
    { front: "Welche drei Ziele verfolgt ein Betrieb?", back: "Leistung, Finanzen und Soziales." },
    { front: "Was ist ein Nachteil des Zeitlohns?", back: "Er bietet wenig direkten Leistungsanreiz." },
    { front: "Wie viele Stellen hat eine flache Hierarchie?", back: "Bis 7. Das führt zur Breitengliederung." },
  ];
  const s = apply(empty(), { type: "save", title: "Organisation", cards }, now);
  const deck = s.decks[0];
  const options = choices(deck, deck.cards[0], "front", "x");
  assert.deepEqual(new Set(options), new Set(cards.slice(0, 4).map(card => card.back)));
});

test("Beispiel übernehmen und Lückentext-Karte anlegen, ohne Doppelte", () => {
  let s = apply(empty(), { type: "save", title: "Büro", cards: [{ front: "die Rechnung", back: "invoice", examples: "Wir zahlen die Rechnung." }] }, now);
  const deck = s.decks[0];
  const card = deck.cards[0];
  s = apply(s, { type: "addExample", deckId: deck.id, cardId: card.id, example: "die Rechnung bezahlen" }, now);
  s = apply(s, { type: "addExample", deckId: deck.id, cardId: card.id, example: "die Rechnung bezahlen" }, now);
  assert.equal(s.decks[0].cards[0].examples, "Wir zahlen die Rechnung.\ndie Rechnung bezahlen");
  s = apply(s, { type: "addCard", deckId: deck.id, front: "Wir zahlen ___.", back: "die Rechnung" }, now);
  s = apply(s, { type: "addCard", deckId: deck.id, front: "Wir zahlen ___.", back: "die Rechnung" }, now);
  assert.equal(s.decks[0].cards.length, 2);
  assert.equal(s.decks[0].cards[1].back, "die Rechnung");
  assert.throws(() => apply(s, { type: "addExample", deckId: deck.id, cardId: crypto.randomUUID(), example: "x" }, now));
});

test("Gemischtes Wiederholen nimmt fällige Karten aus mehreren Sets und bleibt gültig", () => {
  let s = apply(empty(), { type: "save", title: "A", cards: [{ front: "a1", back: "b1" }, { front: "a2", back: "b2" }] }, now);
  s = apply(s, { type: "save", title: "B", cards: [{ front: "c1", back: "d1" }] }, now);
  const [b, a] = s.decks;
  for (const deck of [a, b]) for (const card of deck.cards) s = apply(s, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: false }, now);
  const later = now + 3_600_000;
  s = apply(s, { type: "start", deckId: a.id, mixed: [b.id], mode: "review", direction: "front", filter: "all", writing: false, dueOnly: true }, later);
  assert.deepEqual(s.session?.mixed, [b.id]);
  assert.equal(s.session?.queue.length, 3, "Karten aus beiden Sets");
  const seen = new Set<string>();
  while (s.session && !s.session.done) {
    const q = question(s)!;
    seen.add(q.card.front);
    s = apply(s, { type: "rate", sessionId: s.session.id, cursor: s.session.cursor, grade: 3 }, later);
  }
  assert.deepEqual([...seen].sort(), ["a1", "a2", "c1"]);
  s = apply(s, { type: "delete", deckId: b.id }, later);
  assert.equal(s.session, null, "Löschen eines beteiligten Sets beendet die Runde");
});

test("Grosse gemischte Wiederholungen bleiben speicherbar und nehmen jede Karte höchstens einmal", () => {
  const { state, deck: a } = setup(250);
  let s = apply(state, { type: "save", title: "Weiteres Set", cards: a.cards.map(card => ({ front: card.front, back: card.back })) }, now);
  const b = s.decks[0];
  s = apply(s, { type: "sortCard", deckId: a.id, cardId: a.cards[0].id, direction: "front", known: false }, now);
  const template = s.reviews[a.cards[0].id + ":front"];
  for (const deck of [a, b]) for (const card of deck.cards) {
    const id = card.id + ":front";
    s.reviews[id] = { ...template, cardId: id };
  }
  const later = now + 3_600_000;
  s = apply(s, { type: "start", deckId: a.id, mixed: [b.id, b.id, a.id], mode: "review", direction: "front", filter: "all", dueOnly: true }, later);
  assert.equal(s.session?.queue.length, 400, "die Runde hält die Grenze des gespeicherten Formats ein");
  assert.equal(new Set(s.session!.queue).size, 400);
  assert.deepEqual(s.session?.mixed, [b.id]);
  assert.equal(Object.keys(s.reviews).length, 500, "nicht gewählte fällige Karten bleiben für die nächste Runde erhalten");
  s = apply(empty(), { type: "restore", data: JSON.parse(JSON.stringify(s)) }, later);
  s = apply(s, { type: "rate", sessionId: s.session!.id, cursor: 0, grade: 3 }, later);
  assert.equal(s.session?.cursor, 1, "die nächste Bewertung funktioniert nach Laden der Runde");
});

test("«Kann ich» im Kartenmodus plant vorsichtiger ein als eine bewertete Wiederholung", () => {
  let s = apply(empty(), { type: "save", title: "A", cards: [{ front: "a", back: "b" }, { front: "c", back: "d" }] }, now);
  const deck = s.decks[0];
  s = apply(s, { type: "sortCard", deckId: deck.id, cardId: deck.cards[0].id, direction: "front", known: true }, now);
  const swiped = Date.parse(s.reviews[deck.cards[0].id + ":front"].due);
  s = apply(s, { type: "start", deckId: deck.id, mode: "review", direction: "front", filter: "all", writing: false }, now);
  while (s.session && !s.session.done && question(s)!.card.id !== deck.cards[1].id) s = apply(s, { type: "rate", sessionId: s.session.id, cursor: s.session.cursor, grade: 3 }, now);
  s = apply(s, { type: "rate", sessionId: s.session!.id, cursor: s.session!.cursor, grade: 3 }, now);
  assert.ok(swiped < Date.parse(s.reviews[deck.cards[1].id + ":front"].due));
});

test("«Weiss ich nicht» gilt auch bei Multiple Choice und zählt als falsch", () => {
  const { state, deck } = setup();
  const started = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" }, now);
  assert.equal(question(started)!.kind, "choice");
  const after = submit(started, "");
  assert.equal(after.session!.cursor, 1);
  assert.equal(after.session!.correct, 0);
  assert.equal(after.session!.tally[question(started)!.card.id].missed, true);
});

test("Zwei Karten mit gleicher Frage: die Antwort der anderen zählt auch und steht nie als falsche Wahl da", () => {
  const state = apply(empty(), { type: "save", title: "Doppelt", cards: [{ front: "Bank", back: "Aktivkonto" }, { front: "Bank", back: "Geldinstitut" }, { front: "Kasse", back: "Bargeld" }, { front: "Saldo", back: "Differenz" }] }, now);
  const deck = state.decks[0];
  let started = apply(state, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all", writing: true }, now);
  while (question(started)!.prompt !== "Bank") started = submit(started, question(started)!.answer);
  const q = question(started)!;
  const other = q.answer === "Aktivkonto" ? "Geldinstitut" : "Aktivkonto";
  assert.ok(accepts(deck, q.card, "front", other));
  assert.equal(submit(started, other).session!.correct, started.session!.correct + 1);
  assert.ok(!choices(deck, q.card, "front").includes(other));
});

test("Antwortoptionen in einem grossen Set suchen Zwillingsfragen nicht für jeden Kandidaten erneut", () => {
  let reads = 0;
  const cards = Array.from({ length: 400 }, (_, i) => ({ id: "c" + i,
    get front() { reads++; return "Frage " + i; }, back: "Antwort " + i,
    frontAliases: [], backAliases: [], starred: false }));
  const deck = { id: "deck", title: "Grosses Set", cards };
  assert.equal(choices(deck, cards[0], "front").length, 4);
  assert.ok(reads < 400 * 5, "Fragen wurden " + reads + "-mal gelesen");
});

test("«Set neu starten» löscht den Lernstand dieses Sets und lässt alles andere stehen", () => {
  const make = (state: Workspace, title: string) => apply(state, { type: "save", title, cards: Array.from({ length: 5 }, (_, i) => ({ front: title + i, back: "Antwort " + title + i })) }, 1000);
  let s = make(make(empty(), "A"), "B");
  const [b, a] = s.decks;
  for (const deck of [a, b]) {
    s = apply(s, { type: "sortCard", deckId: deck.id, cardId: deck.cards[0].id, direction: "front", known: false, sortId: crypto.randomUUID() }, 2000);
    s = apply(s, { type: "cardPass", deckId: deck.id, direction: "front", filter: "all", order: deck.cards.map(card => card.id), index: 1, known: [], later: [deck.cards[0].id], done: false }, 2000);
  }
  s = apply(s, { type: "star", deckId: a.id, cardId: a.cards[0].id, starred: true }, 2000);
  s = apply(s, { type: "start", deckId: b.id, mode: "learn", direction: "front", filter: "all", writing: true }, 2000);
  s = apply(s, { type: "start", deckId: a.id, mode: "learn", direction: "front", filter: "all", writing: true }, 2000);
  const points = structuredClone(s.stats);
  s = apply(s, { type: "resetDeck", deckId: a.id }, 3000);
  assert.deepEqual(Object.keys(s.reviews), [b.cards[0].id + ":front"]);
  assert.deepEqual(Object.keys(s.passes!), [b.id + ":front"]);
  assert.deepEqual(Object.keys(s.mistakes), [b.id + ":front"]);
  assert.equal(s.session, null, "offene Runde des Sets ist weg");
  assert.deepEqual(s.pausedSessions!.map(session => session.deckId), [b.id]);
  assert.equal(s.lastSort?.deckId, b.id);
  assert.equal(s.decks.find(deck => deck.id === a.id)!.cards[0].starred, true, "Markierungen bleiben");
  assert.deepEqual(s.stats, points, "Punkte und Serie bleiben");
  assert.throws(() => apply(s, { type: "resetDeck", deckId: "weg" }, 3000));
});

test("Keine Aktion verändert den vorherigen Stand, obwohl sie die Kartentexte mit ihm teilt", () => {
  const freeze = <T,>(value: T): T => {
    if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(freeze); }
    return value;
  };
  let state = setup(6).state;
  const deck = state.decks[0], [a, b] = deck.cards, sortId = crypto.randomUUID();
  // A frozen state throws as soon as anything writes into it.
  const run = (action: Action) => { const before = JSON.stringify(freeze(state)), previous = state; state = apply(state, action, now); assert.equal(JSON.stringify(previous), before, action.type); };
  run({ type: "sortCard", deckId: deck.id, cardId: a.id, direction: "front", known: false, sortId });
  run({ type: "undoSort", sortId });
  run({ type: "sortCard", deckId: deck.id, cardId: b.id, direction: "front", known: true });
  run({ type: "cardPass", deckId: deck.id, direction: "front", filter: "all", order: deck.cards.map(card => card.id), index: 1, known: [b.id], later: [], done: false });
  const shared = state.decks;
  run({ type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all" });
  while (!state.session!.done) {
    const current = state.session!, asked = question(state)!;
    run({ type: "answer", sessionId: current.id, cursor: current.cursor, round: current.round, answer: asked.answer });
  }
  run({ type: "start", deckId: deck.id, mode: "review", direction: "front", filter: "all" });
  if (!state.session!.done) run({ type: "rate", sessionId: state.session!.id, cursor: 0, grade: 3 });
  assert.equal(state.decks, shared, "Lernen kopiert keine Kartentexte");
  run({ type: "star", deckId: deck.id, cardId: a.id, starred: true });
  run({ type: "addExample", deckId: deck.id, cardId: a.id, example: "Satz" });
  run({ type: "addCard", deckId: deck.id, front: "neu", back: "new" });
  run({ type: "setDeckMeta", deckId: deck.id, subject: "Deutsch" });
  run({ type: "save", deckId: deck.id, title: "Neu", cards: state.decks[0].cards.map(card => ({ ...card, back: card.back + "!" })) });
  run({ type: "resetDeck", deckId: deck.id });
  run({ type: "setGoal", goal: 30 });
  run({ type: "delete", deckId: deck.id });
});

test("Mehrfach zurück bis zur ersten Karte, auch nach Mitternacht und nach neuer Bewertung", () => {
  const { state, deck } = setup(4);
  let current = state;
  const ids = deck.cards.map(() => crypto.randomUUID());
  function swipe(index: number, known: boolean) {
    current = apply(current, { type: "sortCard", deckId: deck.id, cardId: deck.cards[index].id, direction: "front",
      known, sortId: ids[index], previousSortId: current.lastSort?.id }, now);
  }
  const undo = (id: string) => apply(current, { type: "undoSort", sortId: id }, now + 86400000);
  swipe(0, false);
  swipe(1, true);
  swipe(2, false);
  assert.throws(() => undo(ids[0]), /nicht mehr/);
  current = undo(ids[2]);
  const obsolete = ids[2];
  ids[2] = crypto.randomUUID();
  swipe(2, true);
  assert.throws(() => undo(obsolete), /nicht mehr/);
  for (const index of [2, 1, 0]) current = undo(ids[index]);
  assert.deepEqual(current.reviews, state.reviews);
  assert.deepEqual(current.mistakes[deck.id + ":front"], []);
  assert.equal(current.lastSort, null);
  assert.equal(Object.values(current.stats!.days)[0].points, 0);
  assert.equal(Object.values(current.stats!.days)[0].cards, 0);
  assert.throws(() => undo(ids[0]), /nicht mehr/);
});

test("Mischen mitten im Durchgang behält alles Bewertete an seinem Platz und zeigt sofort eine andere Karte", () => {
  const cards = ["a", "b", "c", "d", "e", "f"];
  assert.deepEqual(mixRest(cards, 2, items => [...items].reverse()), ["a", "b", "f", "e", "d", "c"]);
  assert.deepEqual(mixRest(cards, 2, items => [...items]), ["a", "b", "d", "e", "f", "c"], "auch wenn der Zufall nichts ändert, kommt eine andere Karte");
  assert.deepEqual(mixRest(cards, 5), cards, "eine einzelne letzte Karte bleibt");
  for (let position = 0; position < cards.length; position++) assert.deepEqual([...mixRest(cards, position)].sort(), cards, "keine Karte geht verloren");
  assert.deepEqual(cards, ["a", "b", "c", "d", "e", "f"], "die alte Reihenfolge bleibt unberührt");
});

/** Writes every card of a set right until it sits, all at the same moment. */
function learnAll(state: Workspace, deckId: string, at: number) {
  const deck = state.decks.find(item => item.id === deckId)!;
  let s = state;
  for (let unit = 0; unit <= deck.cards.length / 7; unit++) {
    s = apply(s, { type: "start", deckId, mode: "learn", direction: "front", filter: "all", writing: true }, at);
    while (!s.session!.done) s = apply(s, { type: "answer", sessionId: s.session!.id, cursor: s.session!.cursor, round: s.session!.round, answer: question(s)!.answer }, at);
  }
  return s;
}
/** Goes through everything that is due and rates it «Gut». */
function reviewAll(state: Workspace, deckId: string, at: number) {
  let s = apply(state, { type: "start", deckId, mode: "review", direction: "front", filter: "all", dueOnly: true }, at);
  while (!s.session!.done) s = apply(s, { type: "rate", sessionId: s.session!.id, cursor: s.session!.cursor, grade: 3 }, at);
  return s;
}
const DAY = 86_400_000;

test("Vor der Prüfung kommt jede Karte nochmals dran, auch wenn ihr Abstand darüber hinausreicht", () => {
  const { state, deck } = setup(40);
  const exam = "2026-11-24", key = (index: number) => deck.cards[index].id + ":front";
  let s = learnAll(apply(state, { type: "setDeckMeta", deckId: deck.id, examDate: exam }, now), deck.id, now);
  const due = (at: number) => dueCards(s, s.decks[0].cards, "front", at).length;
  for (let day = 1; day <= 20; day++) {
    const at = now + day * DAY;
    if (day === 6) assert.ok(Date.parse(s.reviews[key(0)].due) > Date.parse(exam), "nach der zweiten Abfrage läge der nächste Termin nach der Prüfung");
    if (day > 5 && day < 20) assert.equal(due(at), 0, "Tag " + day);
    if (day === 20) {
      assert.equal(dueAt(s, key(0), at), Date.parse("2026-11-23T00:00:00+01:00"), "der Vortag der Prüfung, ab Mitternacht in Zürich");
      assert.equal(due(at), 40);
    }
    if (due(at)) s = reviewAll(s, deck.id, at);
  }
  const eve = now + 20 * DAY;
  assert.equal(due(eve + 60_000), 0, "am gleichen Abend nicht ein zweites Mal");
  assert.equal(due(Date.parse("2026-11-24T07:00:00+01:00")), 0, "am Prüfungstag gilt wieder nur der normale Abstand");
  assert.equal(Object.values(s.reviews).length, 40, "gespeichert wird nichts Zusätzliches");
});

test("Das Auffrischen folgt dem Prüfungsdatum, verteilt grosse Sets und steht auch auf den Knöpfen", () => {
  const { state, deck } = setup(200);
  const seen = new Date(now).toISOString(), far = new Date(now + 90 * DAY).toISOString();
  const reviews = Object.fromEntries(deck.cards.map(card => [card.id + ":front", { cardId: card.id + ":front", due: far, lastReview: seen, stability: 90, stabilityFast: 90, difficulty: 5,
    scheduledDays: 90, scheduleStatus: "review", reps: 3, lapses: 0, state: 2, introduced: "2026-11-03" } as const]));
  const plain: Workspace = { ...state, reviews };
  const dated = (examDate: string | null) => apply(plain, { type: "setDeckMeta", deckId: deck.id, examDate }, now);
  const count = (s: Workspace, day: string) => dueCards(s, s.decks[0].cards, "front", Date.parse(day + "T18:00:00+01:00")).length;
  const s = dated("2026-12-01");
  const days = ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"].map(day => count(s, day));
  assert.equal(days[0], 0);
  assert.equal(days[4], 200, "am letzten Abend war jede Karte an der Reihe");
  for (let i = 1; i < days.length; i++) assert.ok(days[i] - days[i - 1] > 25 && days[i] - days[i - 1] < 80, "auf vier Abende verteilt: " + days);
  assert.equal(count(dated("2026-12-20"), "2026-11-30"), 0, "eine verschobene Prüfung verschiebt auch das Auffrischen");
  assert.equal(count(dated(null), "2026-11-30"), 0);
  assert.equal(count(dated("2026-02-31"), "2026-11-30"), 0, "ein unmögliches Datum stört nicht");

  const id = deck.cards[0].id, at = Date.parse("2026-11-20T18:00:00+01:00");
  assert.ok(previewIntervals(plain, id, "front", at)[2] > 30 * DAY);
  assert.ok(previewIntervals(s, id, "front", at)[2] < 11 * DAY, "der Knopf zeigt den Tag vor der Prüfung, nicht den in ein paar Monaten");
});

test("Vergessen heisst: Die Karte sitzt nicht mehr, bis sie wieder klappt", () => {
  const { state, deck } = setup(4);
  const card = deck.cards[0], id = card.id + ":front";
  const learned = learnAll(state, deck.id, now);
  assert.ok(secure(learned, card.id, "front") && !learnable(learned, card.id, "front"));

  let s = apply(learned, { type: "start", deckId: deck.id, mode: "review", direction: "front", filter: "all", dueOnly: true }, now + 6 * DAY);
  s = apply(s, { type: "rate", sessionId: s.session!.id, cursor: 0, grade: 1 }, now + 6 * DAY);
  assert.equal(secure(s, card.id, "front"), false);
  assert.equal(learnable(s, card.id, "front"), true, "«Lernen» bietet sie wieder an");
  const again = reviewAll(s, deck.id, now + 7 * DAY);
  assert.equal(secure(again, card.id, "front"), true, "ein «Gut» in der Wiederholung reicht");

  // In «Lernen» needs one more written answer: it was learned before.
  s = apply(s, { type: "start", deckId: deck.id, mode: "learn", direction: "front", filter: "all", writing: true }, now + 6 * DAY);
  assert.deepEqual(s.session!.initial, [card.id]);
  s = apply(s, { type: "answer", sessionId: s.session!.id, cursor: 0, round: 1, answer: card.back }, now + 6 * DAY + 60_000);
  assert.equal(s.session!.done, true);
  assert.equal(secure(s, card.id, "front"), true);
  assert.equal(s.reviews[id].state, 2);
});

test("Ein Fehler beim Pauken holt die Karte zurück, eine richtige Antwort verschiebt nichts", () => {
  const { state, deck } = setup(4);
  const learned = learnAll(state, deck.id, now), later = now + DAY;
  const cram = apply(learned, { type: "start", deckId: deck.id, mode: "cram", direction: "front", filter: "all" }, later);
  const answer = (text: string) => apply(cram, { type: "answer", sessionId: cram.session!.id, cursor: 0, round: 1, answer: text }, later);
  assert.deepEqual(answer("Antwort 0").reviews, learned.reviews);
  const missed = answer("keine Ahnung");
  assert.equal(secure(missed, deck.cards[0].id, "front"), false);
  assert.equal(dueCards(missed, deck.cards, "front", later + 11 * 60_000).length, 1);
  assert.equal(dueCards(learned, deck.cards, "front", later + 11 * 60_000).length, 0);
});

test("Wer eine Karte zweimal richtig schreibt, bekommt sie nicht nach zehn Minuten wieder, auch wenn er sie vorher weggewischt hat", () => {
  const { state, deck } = setup(4);
  let s = state;
  for (const card of deck.cards) s = apply(s, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: false }, now);
  s = learnAll(s, deck.id, now + 60_000);
  assert.equal(dueCards(s, deck.cards, "front", now + 12 * 3_600_000).length, 0);
  assert.equal(dueCards(s, deck.cards, "front", now + 2 * DAY).length, 4);
});

test("Eine Liste aus Excel behält ihre Umlaute, auch wenn die Datei nicht in UTF-8 gespeichert ist", () => {
  const list = "die Prüfung;l’école «à côté»\r\ndas Gehör;öffentlich – 5 €";
  const cards = [{ front: "die Prüfung", back: "l’école «à côté»" }, { front: "das Gehör", back: "öffentlich – 5 €" }];
  const read = (bytes: Uint8Array) => parseImport(readText(bytes), ";").cards.map(({ front, back }) => ({ front, back }));
  const windows: Record<string, number> = { "’": 0x92, "–": 0x96, "€": 0x80 };
  assert.deepEqual(read(new TextEncoder().encode(list)), cards, "UTF-8");
  assert.deepEqual(read(new TextEncoder().encode("\uFEFF" + list)), cards, "UTF-8 mit Kennung am Anfang");
  assert.deepEqual(read(Uint8Array.from(list, letter => windows[letter] ?? letter.charCodeAt(0))), cards, "Excel unter Windows: «CSV (Trennzeichen-getrennt)»");
  assert.deepEqual(read(new Uint8Array(Buffer.from("\uFEFF" + list, "utf16le"))), cards, "Excel: «Unicode Text»");
  assert.deepEqual(read(new Uint8Array(Buffer.from("\uFEFF" + list, "utf16le").swap16())), cards, "UTF-16 mit umgekehrter Reihenfolge");
});
