// What the browser checks share: a fresh browser and an empty account for each scenario, and short ways to a certain state.
import assert from "node:assert/strict";
import { chromium } from "playwright";

export const BASE = process.env.KALO_URL ?? "http://127.0.0.1:5173";
export const results = [];

export async function signIn(page) {
  await page.goto(BASE);
  const button = page.getByText("Mit ChatGPT anmelden");
  if (await button.count()) await button.click();
  await page.waitForLoadState("networkidle");
  // Every scenario starts from an empty account and without the one-time swipe demo.
  await page.evaluate(() => localStorage.setItem("kalo-swipe-demo", "done"));
  const status = await page.evaluate(async () => (await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: { type: "restore", data: { decks: [], session: null, reviews: {}, progress: {}, mistakes: {} } } }) })).status);
  assert.equal(status, 200, "Konto zurücksetzen");
  await page.reload();
  await page.waitForLoadState("networkidle");
}

export async function save(page, title, cards) {
  const status = await page.evaluate(async ([title, cards]) => (await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: { type: "save", title, cards } }) })).status, [title, cards]);
  assert.equal(status, 200, "Set speichern");
  await page.reload();
  await page.waitForLoadState("networkidle");
}

/** Home shows every set once: in the main card or as a tile below. */
export async function openDeck(page, title) {
  const by = title ? { hasText: title } : {};
  await page.locator(".learning-primary", by).locator(".primary-foot").or(page.locator(".deck-tile", by)).or(page.locator(".home-exam", by)).first().click();
}

export const post = (page, action) => page.evaluate(async action => {
  const response = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  if (!response.ok) throw Error(action.type + ": " + response.status);
  return response.json();
}, action);

/** Like waitForFunction, but for questions to the server: Playwright takes an unfinished promise for a yes. */
export async function until(page, question, message, arg) {
  for (let i = 0; i < 60; i++) { if (await page.evaluate(question, arg)) return; await page.waitForTimeout(150); }
  assert.fail(message);
}

/** Starts the matching game and waits for the short countdown: the words come with the clock. */
export async function startMatch(page) {
  await page.getByRole("button", { name: "Spiel starten" }).click();
  await page.waitForFunction(() => document.querySelector(".match-tile") && !document.querySelector(".match-count"));
}

/** As if the focus had been running for five minutes already. */
export async function laterInFocus(page) {
  await page.evaluate(() => { const state = JSON.parse(localStorage.getItem("kalo-focus")); localStorage.setItem("kalo-focus", JSON.stringify({ ...state, end: state.end - 300_000 })); });
  await page.reload();
  await page.locator(".bottom-dock nav button", { hasText: "min" }).click();
}

/** After the breath: the finger has to stay on the button for five seconds. */
export async function holdToStop(page) {
  await page.locator(".gate-ways[data-ready]").waitFor({ timeout: 12_000 });
  const box = await page.locator(".hold-button").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.locator(".hold-button").waitFor({ state: "detached", timeout: 9000 });
  await page.mouse.up();
}

/** The dimmed strip under the status bar is there exactly while a window is open. */
export const edge = page => page.evaluate(() => Boolean(document.querySelector(".edge-dim")));

export const vocabulary = [
  { front: "die Rechnung", back: "invoice", examples: "Wir haben die Rechnung bezahlt.\nWe have already paid the invoice." },
  { front: "die Frist", back: "deadline", examples: "The deadline is on Friday." },
  { front: "das Angebot", back: "offer" }, { front: "der Vertrag", back: "contract" }, { front: "die Mahnung", back: "reminder" },
];

export async function scenario(name, viewport, run, { colorScheme, cookies, touch } = {}) {
  // KALO_ONLY="Probeprüfung|Home" runs only the matching scenarios.
  if (process.env.KALO_ONLY && !new RegExp(process.env.KALO_ONLY).test(name)) return;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport, colorScheme, hasTouch: touch, isMobile: touch });
  page.setDefaultTimeout(Number(process.env.KALO_TIMEOUT ?? 15_000));
  if (cookies) await page.context().addCookies(cookies.map(cookie => ({ ...cookie, url: BASE })));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // React reports broken keys, hydration and updates at the wrong time only in the console. Refused requests are part of some checks.
  page.on("console", message => { if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(message.text().split("\n")[0].slice(0, 300)); });
  // Some faults only reach the window, such as a ResizeObserver that keeps triggering itself. The dev server covers the page with them.
  await page.addInitScript(() => addEventListener("error", event => { if (event.message) console.error("Fenster: " + event.message); }));
  try {
    await signIn(page);
    await run(page);
    assert.deepEqual(errors, [], "keine JavaScript-Fehler");
    results.push(["ok", name]);
  } catch (error) {
    if (process.env.KALO_SHOTS) await page.screenshot({ path: process.env.KALO_SHOTS + "/fehler-" + (results.length + 1) + ".png" }).catch(() => undefined);
    const [first, ...rest] = (error instanceof Error ? error.message : String(error)).split("\n");
    // Playwright's log says what stood in the way; without it a rare failure in the CI cannot be explained afterwards.
    const log = [...new Set(rest.map(line => line.trim()).filter(Boolean))].slice(0, 14).map(line => "\n       " + line).join("");
    results.push(["FAIL", name + ": " + first + " (" + (/(\w+)\.e2e\.mjs:(\d+)/.exec(error?.stack ?? "")?.slice(1).join(", ") ?? "?") + ")" + log]);
  } finally {
    await browser.close();
  }
}

export const phone = { width: 390, height: 844 };

export async function openStudy(page, deckId) {
  await page.evaluate(deckId => {
    const state = { kaloView: "study", deckId, tab: "home", prev: "deck" };
    history.replaceState(state, "");
    window.dispatchEvent(new PopStateEvent("popstate", { state }));
  }, deckId);
}

export async function finishedUnit(page) {
  const cards = Array.from({ length: 8 }, (_, i) => ({
    front: "Wie berechnest du den Gewinn aus Umsatz und Aufwand? " + "Abschlusspruefungsaufgabe".repeat(7) + " " + i,
    back: "Antwort " + i, examples: "Ein kurzer Beispielsatz für diese Aufgabe.",
  }));
  await save(page, "Lange Lernkarten", cards);
  const result = await page.evaluate(async () => {
    const post = async action => {
      const response = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      if (!response.ok) throw Error("Vorbereitung: " + response.status);
      return response.json();
    };
    let { workspace } = await (await fetch("/api/workspace")).json();
    ({ workspace } = await post({ type: "start", deckId: workspace.decks[0].id, direction: "front", filter: "all", mode: "learn", writing: true }));
    const session = workspace.session;
    for (const [i, id] of session.initial.entries()) {
      const tally = { seen: true, streak: i < 6 ? 2 : 0, missed: i >= 6 };
      session.tally[id] = tally; workspace.progress[id + ":front"] = tally;
    }
    session.done = true; session.round = 4; session.cursor = session.queue.length;
    session.correct = 6; session.mistakes = session.initial.slice(6);
    await post({ type: "restore", data: workspace });
    return { deckId: session.deckId, sessionId: session.id };
  });
  await page.reload(); await page.waitForLoadState("networkidle");
  await openStudy(page, result.deckId);
  await page.getByRole("heading", { name: "Lerneinheit beendet" }).waitFor();
  return result;
}

/** Real touch events. The mouse says nothing about them: only a finger can lose its gesture to the scrolling browser. */
export async function finger(page) {
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const touch = (type, x, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const centre = async selector => { const box = await page.locator(selector).first().boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  return {
    async tap(selector) { await touch("touchStart", ...await centre(selector)); await touch("touchEnd"); },
    async swipe(selector, dx, dy = 0) {
      const [x, y] = await centre(selector);
      await touch("touchStart", x, y);
      for (let i = 1; i <= 10; i++) { await touch("touchMove", x + dx * i / 10, y + dy * i / 10); await page.waitForTimeout(12); }
      await touch("touchEnd");
    },
  };
}
