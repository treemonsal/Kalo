import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "../lib/learning.ts";
import { MATCH_PAIRS, pickPairs, seconds, tileSize, tilesFor } from "../lib/match.ts";
import { guessLanguage } from "../lib/speech.ts";

const card = (id: string, front: string, back: string): Card => ({ id, front, back, frontAliases: [], backAliases: [], starred: false });

test("Zuordnen nimmt höchstens sechs Paare und jede Kachel hat genau einen Partner", () => {
  const cards = Array.from({ length: 20 }, (_, i) => card("c" + i, "Begriff " + i, "Antwort " + i));
  const pairs = pickPairs(cards);
  assert.equal(pairs.length, MATCH_PAIRS);
  const tiles = tilesFor(pairs);
  assert.equal(tiles.length, MATCH_PAIRS * 2);
  for (const tile of tiles) assert.equal(tiles.filter(other => other.cardId === tile.cardId).length, 2);
});

test("Zuordnen lässt doppelte oder gleiche Texte weg, damit kein Paar zweideutig ist", () => {
  const cards = [card("a", "Soll", "linke Seite"), card("b", "soll ", "andere Antwort"), card("c", "Haben", "linke Seite"), card("d", "Gleich", "gleich"), card("e", "Saldo", "Differenz")];
  const pairs = pickPairs(cards, 10);
  const texts = pairs.flatMap(item => [item.front.trim().toLowerCase(), item.back.trim().toLowerCase()]);
  assert.equal(new Set(texts).size, texts.length);
  assert.ok(!pairs.some(item => item.id === "d"));
  assert.ok(pairs.length >= 2 && pairs.length <= 3);
});

test("Zeit und Kachelgrösse sind lesbar", () => {
  assert.equal(seconds(23_456), "23.4 s");
  assert.equal(tileSize("Soll"), "l");
  assert.equal(tileSize("Erfolgsrechnung"), "s");
  assert.equal(tileSize("Übersicht über Vermögen (Aktiven) und Kapital (Passiven) an einem Stichtag"), "s");
});

test("Zuordnen findet zwei mögliche Paare auch nach einem blockierenden ersten Paar", context => {
  context.mock.method(Math, "random", () => 0.999999);
  const cards = [card("ab", "A", "B"), card("ac", "A", "C"), card("bd", "B", "D")];
  assert.deepEqual(pickPairs(cards).map(item => item.id), ["ac", "bd"]);
  assert.equal(pickPairs(cards, 1).length, 1);
  assert.equal(pickPairs(cards, 0).length, 0);
});

test("Die Vorlesesprache wird pro Text erkannt, Deutsch gewinnt bei Gleichstand", () => {
  assert.equal(guessLanguage("balance sheet"), "en-GB");
  assert.equal(guessLanguage("the right side of the account"), "en-GB");
  assert.equal(guessLanguage("Schulden der Firma bei anderen"), "de-CH");
  assert.equal(guessLanguage("la société et le compte"), "fr-CH");
  assert.equal(guessLanguage("Bilanz"), "de-CH");
});
