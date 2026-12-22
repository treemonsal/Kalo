import assert from "node:assert/strict";
import test from "node:test";
import { accepts, apply, choices, closestAnswer, empty, matches, type Action, type Card, type Deck, type Workspace } from "../lib/learning.ts";
import { closest, spelling } from "../lib/spelling.ts";

const card = (back: string, front = "Frage"): Card => ({ id: crypto.randomUUID(), front, back, frontAliases: [], backAliases: [], starred: false });
const right = (answer: string, typed: string) => matches(card(answer), "front", typed);

test("Was Tastatur und Gewohnheit dazutun, macht eine Antwort nicht falsch", () => {
  for (const [answer, typed] of [
    ["l'entreprise", "l’entreprise"], ["l’entreprise", "l'entreprise"], ["How are you?", "how are you"], ["Der Vertrag gilt.", "Der Vertrag gilt"],
    ["CHF 1'000.00", "CHF 1’000.00"], ["CHF 1'000'000", "chf 1000000"], ["5 %", "5%"], ["Soll / Haben", "Soll/Haben"], ["E‑Mail", "E-Mail"], ["«Hallo»", "\"Hallo\""], ["¿Qué tal?", "Qué tal"],
  ]) assert.equal(right(answer, typed), true, answer + " | " + typed);
});

test("Eine Anmerkung in Klammern muss niemand mitschreiben, eine Formel schon", () => {
  for (const typed of ["la matière", "la matière (école)", "la matière école"]) assert.equal(right("la matière (école)", typed), true, typed);
  assert.equal(right("(sich) bewerben", "bewerben"), true);
  assert.equal(right("der Käufer(in)", "der Käuferin"), true);
  assert.equal(right("Kaufvertrag (OR Art. 184)", "Kaufvertrag"), true);
  assert.equal(right("3(x+2)", "3"), false);
  assert.equal(right("3(x+2)", "3x+2"), false);
  assert.equal(right("=SUMME(A1:A3)", "=SUMME"), false);
});

test("Streng zählt jeder Buchstabe", () => {
  for (const [answer, typed] of [["la matière", "la matiere"], ["der Kaufvertrag", "Kaufvertrag"], ["1291", "1292"], ["Soll / Haben", "Soll"], ["-5", "5"], ["1.5", "15"], ["deadline", "deadlin"], ["?", "!"]])
    assert.equal(right(answer, typed), false, answer + " | " + typed);
  assert.equal(right("?", "?"), true);
});

test("Eine Auswahl zeigt nie zwei Antworten, die beide als richtig gelten", () => {
  const cards = [card("Gewinn", "a"), card("Gewinn.", "b"), card("Verlust", "c"), card("Aufwand", "d"), card("Ertrag", "e")];
  const options = choices({ id: crypto.randomUUID(), title: "T", cards } as Deck, cards[0], "front");
  assert.equal(options.length, 4);
  assert.equal(options.filter(option => matches(cards[0], "front", option)).length, 1);
});

test("Bei einer fast richtigen Antwort stehen die fehlenden Buchstaben fest", () => {
  const marked = (typed: string, answer: string) => spelling(typed, answer)?.map(piece => piece.missed ? "[" + piece.text + "]" : piece.text).join("") ?? null;
  assert.equal(marked("la matiere", "la matière"), "la mati[è]re");
  assert.equal(marked("Kaufvertrag", "der Kaufvertrag"), "[der] Kaufvertrag");
  assert.equal(marked("l’entrprise", "l'entreprise"), "l'entr[e]prise");
  assert.equal(marked("Huas", "Haus")!.replace(/[[\]]/g, ""), "Haus");
  assert.match(marked("teh", "the")!, /\[.\]/);
  assert.equal(marked("DEADLINE", "deadline"), "deadline", "Gross und klein zählt nicht, also wird es auch nicht markiert");
  assert.equal(marked("Hund", "Katze"), null, "zu verschieden: Marken wären nur Lärm");
  assert.equal(marked("", "Katze"), null);
  assert.equal(closest("la matiere", "la matière (école)").text, "la matière", "verglichen wird mit der Fassung, die gemeint war");
  assert.equal(closest("la matière école", "la matière (école)").off, 0);
});

const deckOf = (answers: string[], strict?: boolean): Deck => ({ id: crypto.randomUUID(), title: "T", cards: answers.map((answer, i) => card(answer, "Frage " + i)), ...(strict ? { strict } : {}) });
const counts = (answer: string, typed: string, others: string[] = [], strict = false) => {
  const deck = deckOf([answer, ...others], strict);
  return accepts(deck, deck.cards[0], "front", typed);
};

test("Normal zählen Gross und klein, Akzente, Apostrophe und kleine Tippfehler nicht", () => {
  for (const [answer, typed] of [
    ["Haus", "haus"], ["Haus", "Huas"], ["Haus", "Hauss"], ["die Firma", "dei Firma"], ["deadline", "deadlin"], ["receive", "recieve"], ["accommodation", "acomodation"],
    ["la matière", "la matiere"], ["être", "etre"], ["école", "Ecole"], ["le cœur", "le coeur"], ["l'entreprise", "lentreprise"], ["l'entreprise", "l entrprise"],
    ["Zürich", "Zurich"], ["Zürich", "Zuerich"], ["Straße", "Strasse"], ["E-Mail", "email"], ["Kaufvertrag", "Kauf vertrag"], ["z.B.", "zB"], ["rouge, vert", "rouge vert"],
    ["der Kaufvertrag", "Kaufvertrag"], ["das Unternehmen", "Unternhemen"], ["Kaufvertrag", "der Kaufvertrag"], ["to apply", "apply"],
  ]) {
    assert.equal(counts(answer, typed), true, answer + " | " + typed);
    if (typed !== "haus") assert.equal(counts(answer, typed, [], true), false, "streng: " + answer + " | " + typed);
  }
  assert.equal(counts("Haus", "haus", [], true), true, "gross und klein zählt auch streng nicht: Das Handy schreibt den Anfang selbst gross");
});

test("Was ein anderes Wort oder eine andere Zahl ist, bleibt falsch", () => {
  for (const [answer, typed] of [
    ["Haus", "Maus"], ["Import", "Export"], ["Aktivkonto", "Passivkonto"], ["Arbeitgeber", "Arbeitnehmer"], ["legal", "illegal"], ["Juni", "Juli"], ["un", "une"],
    ["das Aktivkonto", "die Aktivkonto"], ["la matière", "matière"], ["la matière", "le matière"], ["Soll / Haben", "Soll"], ["1291", "1292"], ["CHF 1000", "CHF 100"], ["12", "1 2"],
    ["a+b=c+d", "a-b=c+d"], ["f'(x)", "f(x)"], ["x-2", "x2"], ["C++", "C"], ["Katze", "Hund"], ["Katze", " "],
  ]) assert.equal(counts(answer, typed), false, answer + " | " + typed);
});

test("Zwei ähnliche Karten im gleichen Set werden nicht verwechselt", () => {
  assert.equal(counts("Mikroökonomie", "Makroökonomie", ["Makroökonomie"]), false);
  assert.equal(counts("Mikroökonomie", "Makroökonmie", ["Makroökonomie"]), false, "auch vertippt ist es näher an der anderen Karte");
  assert.equal(counts("Mikroökonomie", "Mikroökonmie", ["Makroökonomie"]), true);
  assert.equal(counts("schön", "schon", ["schon"]), false);
  assert.equal(counts("schön", "schon"), true);
  // Two cards that ask the same thing: either answer counts, also with a slip.
  const deck = deckOf(["schnell", "rasch"]);
  deck.cards[1].front = deck.cards[0].front;
  assert.equal(accepts(deck, deck.cards[0], "front", "rsach"), true);
});

test("Die Korrektur gehört zum Set und gilt beim Lernen auf Gerät und Server gleich", () => {
  const now = Date.parse("2026-12-22T14:00:00+01:00");
  let s = apply(empty(), { type: "save", title: "Verben", cards: [{ front: "sein", back: "être" }] } as Action, now);
  const id = s.decks[0].id;
  const correct = (state: Workspace, answer: string) => {
    const open = apply(state, { type: "start", deckId: id, mode: "cram", direction: "front", filter: "all" }, now);
    return apply(open, { type: "answer", sessionId: open.session!.id, cursor: 0, round: 1, answer }, now).session!.correct;
  };
  assert.equal(correct(s, "etre"), 1);
  s = apply(s, { type: "setDeckMeta", deckId: id, strict: true }, now);
  assert.equal(correct(s, "etre"), 0);
  assert.equal(correct(s, "Être"), 1);
  s = apply(s, { type: "setDeckMeta", deckId: id, examDate: "2027-01-20" }, now);
  assert.equal(s.decks[0].strict, true, "das Prüfungsdatum ändert die Korrektur nicht");
  assert.equal(apply(empty(), { type: "restore", data: JSON.parse(JSON.stringify(s)) } as Action, now).decks[0].strict, true, "die Sicherung nimmt sie mit");
  s = apply(s, { type: "setDeckMeta", deckId: id, strict: false }, now);
  assert.equal("strict" in s.decks[0], false);
});

test("Auch die lockere Korrektur unterscheidet Rechenzeichen, Formeln und Einheiten", () => {
  for (const [answer, typed] of [["a−b", "a/b"], ["a/b", "ab"], ["x - y", "xy"], ["4 (kg)", "4"], ["=SUMME(AB)", "=SUMME"]]) {
    assert.equal(counts(answer, typed), false, answer + " | " + typed);
  }
  assert.ok(counts("a − b", "a-b"));
  assert.ok(counts("E-Mail", "email"));
});

test("Bei mehreren möglichen Lösungen gehört die Korrektur zur getippten Antwort", () => {
  const deck = deckOf(["time limit", "last day"]);
  deck.cards[0].backAliases = ["deadline"];
  deck.cards[1].front = deck.cards[0].front;
  assert.equal(closestAnswer(deck, deck.cards[0], "front", "deadlin").text, "deadline");
  assert.equal(closestAnswer(deck, deck.cards[0], "front", "last day").off, 0);
});

test("Eine französische Umkehrfrage ist keine Formel und wird locker korrigiert wie jeder andere Satz", () => {
  for (const [answer, typed] of [
    ["Quel âge a-t-il ?", "Quel age a-t-il?"], ["Quel âge a-t-il ?", "Quel âge a t il"], ["Y a-t-il une banque près d'ici ?", "Y a-t-il une banque pres d'ici"],
    ["Y a-t-il une banque ?", "Y a-t il une banque"], ["Y a-t-il une banque ?", "Y a-t'il une banque"], ["Combien y a-t-il de collaborateurs ?", "Combien y a-t-il de colaborateurs"],
    ["Qu'a-t-elle réservé ?", "Qu’a-t-elle reserve"], ["A-t-on signé ?", "A-t-on signe"],
  ]) {
    assert.equal(counts(answer, typed), true, answer + " | " + typed);
    assert.equal(counts(answer, typed, [], true), false, "streng: " + answer + " | " + typed);
  }
  assert.equal(counts("Y a-t-il une banque ?", "Y a-t-il une poste"), false);
});

test("Neben einem Buchstabenpaar wie A/B darf man sich vertippen, im Paar selbst nicht", () => {
  assert.equal(counts("Kategorie A/B", "Kategrie A/B"), true);
  assert.equal(counts("Kategorie A/B", "Kategorie A / B"), true);
  for (const typed of ["Kategorie A-B", "Kategorie AB", "Kategorie A/C", "Kategorie B/A", "Kategorie A"]) assert.equal(counts("Kategorie A/B", typed), false, typed);
  for (const [answer, typed] of [["xy", "x-y"], ["a-b-c", "a-b/c"], ["a-b=c", "a-b=d"], ["f(a-b)", "g(a-b)"]]) assert.equal(counts(answer, typed), false, answer + " | " + typed);
});

test("Eine Notiz hinter einer Zahl muss niemand mitschreiben, eine Einheit schon", () => {
  for (const [answer, typed] of [
    ["1848 (Bundesverfassung)", "1848"], ["1848 (Bundesverfassung)", "1848 Bundesverfassung"], ["1291 (Rütlischwur)", "1291"], ["26 (Kantone)", "26"], ["1912 (ZGB und OR)", "1912"],
    ["4 (kg)", "4 kg"], ["80 (km/h)", "80 km/h"], ["30 (Tage)", "30 Tage"], ["1'000 (CHF)", "1000 CHF"], ["41'285 (km2)", "41285 km2"],
  ]) {
    assert.equal(counts(answer, typed), true, answer + " | " + typed);
    assert.equal(counts(answer, typed, [], true), true, "streng: " + answer + " | " + typed);
  }
  for (const [answer, typed] of [["4 (kg)", "4"], ["80 (km/h)", "80"], ["1'000 (CHF)", "1000"], ["30 (Tage)", "30"], ["3 [Monate]", "3"], ["41'285 (km2)", "41285"], ["12 (Mio. Franken)", "12"], ["4 (kg)", "5 kg"], ["1848 (Bundesverfassung)", "1849"]])
    assert.equal(counts(answer, typed), false, answer + " | " + typed);
});
