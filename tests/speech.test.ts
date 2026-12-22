import assert from "node:assert/strict";
import test from "node:test";
import { cardLanguage, guessLanguage, localVoice, speechPreference } from "../lib/speech.ts";

test("Einzelne englische Lernwörter werden englisch vorgelesen; die Sprache bleibt korrigierbar", () => {
  for (const text of ["invoice", "deadline", "offer", "contract", "reminder"]) assert.equal(guessLanguage(text), "en-GB", text);
  assert.equal(speechPreference("en-GB"), "en-GB");
  assert.equal(speechPreference("fr-CH"), "fr-CH");
  assert.equal(speechPreference("unbekannt"), "auto");
});

test("Nur ausdrücklich lokale Stimmen derselben Sprache sind erlaubt", () => {
  const remote = { lang: "en-GB", localService: false };
  const local = { lang: "en-US", localService: true };
  const exact = { lang: "en_GB", localService: true };
  assert.equal(localVoice([remote, local], "en-GB"), local);
  assert.equal(localVoice([remote, local, exact], "en-GB"), exact);
  assert.equal(localVoice([remote], "en-GB"), undefined);
  assert.equal(localVoice([local], "de-CH"), undefined);
  assert.equal(localVoice([], "en-GB"), undefined);
});

test("ein einzelnes Wort folgt der Sprache seiner Kartenseite", () => {
  const card = (front: string, back: string) => ({ front, back });
  const words = { title: "Unit 4", cards: [card("house", "Haus"), card("the bridge", "die Brücke"), card("tree", "Baum")] };
  assert.equal(cardLanguage("house", words, "front"), "en-GB");
  assert.equal(cardLanguage("Haus", words, "back"), "de-CH");
  const bare = { title: "Englisch", cards: [card("house", "Haus"), card("tree", "Baum")] };
  assert.equal(cardLanguage("tree", bare, "front"), "en-GB", "der Titel nennt die Fremdsprache");
  assert.equal(cardLanguage("Baum", bare, "back"), "de-CH");
  const turned = { title: "Voc", subject: "Französisch", cards: [card("Haus", "maison"), card("Baum", "arbre")] };
  assert.equal(cardLanguage("maison", turned, "back"), "fr-CH");
  const german = { title: "Rechnungswesen", cards: [card("Bilanz", "Gegenüberstellung von Aktiven und Passiven")] };
  assert.equal(cardLanguage("Bilanz", german, "front"), "de-CH");
  assert.equal(cardLanguage("What is the value of an asset?", german, "front"), "en-GB", "ein ganzer Satz spricht für sich");
  assert.equal(cardLanguage("invoice", undefined, "front"), "en-GB", "ohne Set zählt das Wort");
});
