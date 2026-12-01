import assert from "node:assert/strict";
import test from "node:test";
import { guessLanguage, localVoice, speechPreference } from "../lib/speech.ts";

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
