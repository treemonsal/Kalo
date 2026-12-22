import assert from "node:assert/strict";
import test from "node:test";
import { advanceFocus, clock, doneToday, freshFocus, isFocus, pauseFocus, remaining, resetFocus, startFocus } from "../lib/focus.ts";
import { focusScene, growthOf, homeScene, nextScene, SCENES } from "../lib/mascot.ts";

const MINUTE = 60_000;
const noon = Date.parse("2026-12-22T11:00:00Z");

test("Fokus: Anhalten behält die Restzeit, Weiter rechnet ab jetzt", () => {
  const running = startFocus(freshFocus(25), noon);
  const paused = pauseFocus(running, noon + 10 * MINUTE);
  assert.equal(remaining(paused, noon + 60 * MINUTE), 15 * MINUTE);
  assert.equal(remaining(startFocus(paused, noon + 60 * MINUTE), noon + 61 * MINUTE), 14 * MINUTE);
});

test("Fokus: nach der Zeit folgt die Pause, danach ein bereiter Timer; jede Phase zählt einmal", () => {
  const running = startFocus(freshFocus(25), noon);
  assert.equal(advanceFocus(running, noon + 24 * MINUTE), running);
  const rest = advanceFocus(running, noon + 25 * MINUTE);
  assert.deepEqual([rest.phase, remaining(rest, noon + 26 * MINUTE), rest.done], ["break", 4 * MINUTE, 25]);
  assert.equal(advanceFocus(rest, noon + 26 * MINUTE), rest);
  const ready = advanceFocus(rest, noon + 31 * MINUTE);
  assert.deepEqual([ready.phase, ready.end, ready.left, ready.done], ["focus", null, 25 * MINUTE, 25]);
});

test("Fokus: war die App lange zu, zählt die Runde zum Tag, an dem sie endete", () => {
  const later = noon + 30 * 60 * MINUTE;
  const state = advanceFocus(startFocus(freshFocus(45), noon), later);
  assert.equal(state.end, null);
  assert.equal(doneToday(state, noon), 45);
  assert.equal(doneToday(state, later), 0);
  assert.equal(doneToday(resetFocus(state, 15), noon), 45);
});

test("Fokus: Anzeige und gespeicherter Stand", () => {
  assert.deepEqual([clock(25 * MINUTE), clock(61_001), clock(500), clock(0)], ["25:00", "1:02", "0:01", "0:00"]);
  assert.ok(isFocus(JSON.parse(JSON.stringify(freshFocus()))));
  for (const broken of [null, {}, { ...freshFocus(), minutes: 0 }, { ...freshFocus(), end: "x" }]) assert.equal(isFocus(broken), false);
});

test("Kalo: Szene passt zum Tag, ein Tipp führt durch alle", () => {
  const base = { hour: 14, sets: 2, reached: false, atRisk: false, due: 0 };
  assert.deepEqual([homeScene(base), homeScene({ ...base, sets: 0 }), homeScene({ ...base, hour: 2 }), homeScene({ ...base, reached: true }), homeScene({ ...base, atRisk: true, hour: 20 }), homeScene({ ...base, hour: 7 }), homeScene({ ...base, due: 3 })],
    ["idle", "wave", "sleep", "music", "flame", "coffee", "read"]);
  const seen = new Set<string>();
  let scene = SCENES[0] as typeof SCENES[number];
  for (let i = 0; i < SCENES.length; i += 1) { seen.add(scene); scene = nextScene(scene); }
  assert.equal(seen.size, SCENES.length);
  const running = startFocus(freshFocus(25), noon);
  const scenes = new Set(Array.from({ length: 25 }, (_, i) => focusScene(running, i * MINUTE, "music")));
  assert.ok(scenes.has("music") && scenes.size >= 3, "wechselt die Beschäftigung");
  assert.ok(Array.from({ length: 25 }, (_, i) => focusScene(running, i * MINUTE, "rain")).includes("rain"), "Regenklang: das Blatt wird zum Schirm");
  assert.ok(!Array.from({ length: 25 }, (_, i) => focusScene(running, i * MINUTE, "off")).some(item => item === "rain" || item === "music"), "ohne Klang kein Regen");
});

test("Kalo wächst mit dem Tagesziel: Knospe, Blatt, zweites Blatt, Blüte", () => {
  assert.deepEqual([0, 1, 9, 10, 19, 20, 45].map(points => growthOf(points, 20)), [0, 1, 1, 2, 2, 3, 3]);
});
