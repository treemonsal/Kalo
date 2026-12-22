import assert from "node:assert/strict";
import test from "node:test";
import { dragOffset, sideways, swipeIntent, swipeStep, throwSlope } from "../lib/swipe.ts";

test("Ein kurzer Tipp bewegt die Karte nicht, ein schneller Wisch blättert", () => {
  assert.equal(swipeStep(-3, -0.04, 320, true, true), 0);
  assert.equal(swipeStep(-27, -0.9, 320, true, true), 1);
  assert.equal(swipeStep(82, 0, 320, true, true), -1);
});

test("Grenzen geben nach und blockieren Blättern aus dem Set", () => {
  assert.equal(swipeStep(120, 0.5, 320, false, true), 0);
  assert.equal(swipeStep(-120, -0.5, 320, true, false), 0);
  assert.equal(dragOffset(-80, 320, true, true), -80);
  assert.ok(dragOffset(-80, 320, true, false) > -40);
});

test("Richtungswechsel beim Loslassen kann einen begonnenen Wisch abbrechen", () => {
  assert.equal(swipeStep(-75, 0.9, 320, true, true), 0);
});

test("Kurze ruhige Gesten und kleine Diagonalen werden in beiden Richtungen erkannt", () => {
  assert.equal(swipeStep(-52, 0, 360, true, true), 1);
  assert.equal(swipeStep(52, 0, 360, true, true), -1);
  assert.equal(swipeStep(-60, Number.NaN, 420, true, true), 1);
  assert.equal(swipeIntent(50, 55), "horizontal");
  assert.equal(swipeIntent(-50, 35), "horizontal");
  assert.equal(swipeIntent(4, 40), "vertical");
  assert.equal(swipeIntent(3, 4), "pending");
});

test("Freies Wischen: nur der seitliche Anteil bewertet, die Flugbahn folgt der Hand", () => {
  assert.equal(sideways(20, -200), 0, "fast senkrecht zählt nicht");
  assert.equal(sideways(-100, 100), -70);
  assert.equal(swipeStep(sideways(100, -90), 0, 360, true, true), -1, "nach oben rechts ist «Kann ich»");
  assert.equal(throwSlope(100, -50, 0, 0, 1), -0.5, "langsam losgelassen: Richtung des Wegs");
  assert.equal(throwSlope(100, 0, 1000, -800, 1), -0.8, "geworfen: Richtung der Bewegung");
  assert.equal(throwSlope(0, 0, 0, 0, 1), 0, "Knopf: gerade zur Seite");
  assert.equal(throwSlope(5, 400, 0, 0, 1), 1.7, "nie steiler als die Karte den Bildschirm seitlich verlässt");
});
