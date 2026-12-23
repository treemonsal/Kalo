// Browser checks for the flows that unit tests cannot see: gestures, examples, navigation, small screens.
// Run against a running dev server: `npm run dev` in one terminal, `npm run e2e` in another (or set KALO_URL).
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = process.env.KALO_URL ?? "http://127.0.0.1:5173";
const results = [];

async function signIn(page) {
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

async function save(page, title, cards) {
  const status = await page.evaluate(async ([title, cards]) => (await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: { type: "save", title, cards } }) })).status, [title, cards]);
  assert.equal(status, 200, "Set speichern");
  await page.reload();
  await page.waitForLoadState("networkidle");
}

/** Home shows every set once: in the main card or as a tile below. */
async function openDeck(page, title) {
  const by = title ? { hasText: title } : {};
  await page.locator(".learning-primary", by).locator(".primary-foot").or(page.locator(".deck-tile", by)).or(page.locator(".home-exam", by)).first().click();
}

const post = (page, action) => page.evaluate(async action => {
  const response = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  if (!response.ok) throw Error(action.type + ": " + response.status);
  return response.json();
}, action);

/** Like waitForFunction, but for questions to the server: Playwright takes an unfinished promise for a yes. */
async function until(page, question, message, arg) {
  for (let i = 0; i < 60; i++) { if (await page.evaluate(question, arg)) return; await page.waitForTimeout(150); }
  assert.fail(message);
}

/** Starts the matching game and waits for the short countdown: the words come with the clock. */
async function startMatch(page) {
  await page.getByRole("button", { name: "Spiel starten" }).click();
  await page.waitForFunction(() => document.querySelector(".match-tile") && !document.querySelector(".match-count"));
}

/** As if the focus had been running for five minutes already. */
async function laterInFocus(page) {
  await page.evaluate(() => { const state = JSON.parse(localStorage.getItem("kalo-focus")); localStorage.setItem("kalo-focus", JSON.stringify({ ...state, end: state.end - 300_000 })); });
  await page.reload();
  await page.locator(".bottom-dock nav button", { hasText: "min" }).click();
}

/** After the breath: the finger has to stay on the button for five seconds. */
async function holdToStop(page) {
  await page.locator(".gate-ways[data-ready]").waitFor({ timeout: 12_000 });
  const box = await page.locator(".hold-button").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.locator(".hold-button").waitFor({ state: "detached", timeout: 9000 });
  await page.mouse.up();
}

/** The dimmed strip under the status bar is there exactly while a window is open. */
const edge = page => page.evaluate(() => Boolean(document.querySelector(".edge-dim")));

const vocabulary = [
  { front: "die Rechnung", back: "invoice", examples: "Wir haben die Rechnung bezahlt.\nWe have already paid the invoice." },
  { front: "die Frist", back: "deadline", examples: "The deadline is on Friday." },
  { front: "das Angebot", back: "offer" }, { front: "der Vertrag", back: "contract" }, { front: "die Mahnung", back: "reminder" },
];

async function scenario(name, viewport, run, { colorScheme, cookies, touch } = {}) {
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
    results.push(["FAIL", name + ": " + first + " (Zeile " + (/app\.e2e\.mjs:(\d+)/.exec(error?.stack ?? "")?.[1] ?? "?") + ")" + log]);
  } finally {
    await browser.close();
  }
}

const phone = { width: 390, height: 844 };

async function openStudy(page, deckId) {
  await page.evaluate(deckId => {
    const state = { kaloView: "study", deckId, tab: "home", prev: "deck" };
    history.replaceState(state, "");
    window.dispatchEvent(new PopStateEvent("popstate", { state }));
  }, deckId);
}

async function finishedUnit(page) {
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

await scenario("Lernlayouts: lange Abschlüsse bleiben im Bildschirm, volle Fragebreite und inhaltsgrosse Beispiele", phone, async page => {
  const { deckId } = await finishedUnit(page);
  for (const [width, height] of [[390, 844], [375, 667], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const layout = await page.locator(".learn").evaluate(element => {
      const box = selector => { const { left, right, top, bottom } = element.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom }; };
      const panel = element.querySelector(".learn-panel");
      const reach = panel.scrollHeight - panel.clientHeight;
      panel.scrollTop = 99999;
      return { page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], panel: box(".learn-panel"), main: box(".dock-main button"), more: box(".dock-more"), reach, scrolled: panel.scrollTop };
    });
    assert.ok(layout.page[0] <= width && layout.page[1] <= height, "nichts ragt über den Bildschirm: " + JSON.stringify(layout));
    assert.ok(layout.panel.left >= 0 && layout.panel.right <= width && layout.panel.bottom <= layout.main.top && layout.more.bottom <= height && layout.main.right <= width, JSON.stringify(layout));
    assert.ok(Math.abs(layout.scrolled - layout.reach) <= 1, "ein langer Abschluss scrollt in sich bis zum Ende: " + JSON.stringify(layout));
  }
  await page.setViewportSize(phone);
  await page.evaluate(async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    workspace.session.done = false; workspace.session.round = 2; workspace.session.cursor = 0;
    await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { type: "restore", data: workspace } }) });
  });
  await page.reload(); await page.waitForLoadState("networkidle"); await openStudy(page, deckId);
  await page.getByRole("heading", { name: "Runde 1 geschafft" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "Rundenpause läuft nicht seitlich über");
  await page.evaluate(async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    const session = workspace.session;
    session.initial = session.initial.slice(6); session.queue = [...session.initial];
    session.round = 1; session.cursor = 0;
    await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { type: "restore", data: workspace } }) });
  });
  await page.reload(); await page.waitForLoadState("networkidle"); await openStudy(page, deckId);
  const field = page.locator(".answer-field textarea"); await field.waitFor();
  const widths = await page.locator(".question").evaluate(element => ({
    prompt: element.querySelector(".prompt").getBoundingClientRect().width,
    field: element.querySelector("textarea").getBoundingClientRect().width,
    promptTop: element.querySelector(".prompt").getBoundingClientRect().top,
    helpBottom: element.querySelector(".examples-button").getBoundingClientRect().bottom,
  }));
  assert.ok(Math.abs(widths.prompt - widths.field) < 2 && widths.helpBottom <= widths.promptTop, "Frage nutzt volle Breite: " + JSON.stringify(widths));
  const answer = "Umlaufvermögen vor Anlagevermögen. " + "Abschlusspruefungsaufgabe".repeat(20);
  await field.fill(answer);
  assert.equal(await field.inputValue(), answer);
  assert.equal(await field.evaluate(element => element.scrollWidth > element.clientWidth + 1), false, "weicher Umbruch innerhalb der ganzen Feldbreite");
  await page.route("**/api/explain", route => route.fulfill({ json: { front: { term: "", meanings: [] }, back: { term: "", meanings: [] } } }));
  await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).click();
  await page.waitForTimeout(400);
  const examples = await page.locator(".examples-dialog").evaluate(element => {
    const box = element.getBoundingClientRect();
    const copy = element.querySelector(".examples-copy").getBoundingClientRect();
    const action = element.querySelector(".examples-card > a").getBoundingClientRect();
    return { height: box.height, top: box.top, bottom: box.bottom, gap: action.top - copy.bottom };
  });
  assert.ok(examples.height < 420 && examples.top >= 15 && examples.bottom <= 829 && examples.gap <= 24, "kurzes Beispiel: " + JSON.stringify(examples));
  await page.getByRole("button", { name: "Beispiele schliessen" }).click();
  await page.evaluate(async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    const id = workspace.session.queue[0];
    workspace.decks[0].cards.find(card => card.id === id).examples = Array.from({ length: 65 }, (_, i) => "Beispielsatz " + i + ": ein ausführlicher Vergleich aus dem Alltag.").join("\n");
    await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { type: "restore", data: workspace } }) });
  });
  await page.reload(); await page.waitForLoadState("networkidle"); await openStudy(page, deckId);
  await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).click();
  await page.waitForTimeout(400);
  const long = await page.locator(".examples-dialog").evaluate(element => {
    const box = element.getBoundingClientRect(), copy = element.querySelector(".examples-copy");
    const action = element.querySelector(".examples-card > a").getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, height: box.height, scroll: copy.scrollHeight > copy.clientHeight, actionBottom: action.bottom };
  });
  assert.ok(long.height <= 813 && long.top >= 15 && long.bottom <= 829 && long.scroll && long.actionBottom <= 829, "langes Beispiel bleibt lesbar: " + JSON.stringify(long));
});

await scenario("Offene Karten: sofort offline weiterlernen, Doppeltipp sicher, Neustart und Abgleich erhalten Antworten", phone, async page => {
  const { sessionId } = await finishedUnit(page);
  const offline = route => {
    const action = route.request().postDataJSON()?.action;
    return action && ["continueLearn", "answer"].includes(action.type) ? route.abort("failed") : route.continue();
  };
  await page.route("**/api/workspace", offline);
  await page.getByRole("button", { name: "Offene Karten üben" }).evaluate(element => { element.click(); element.click(); });
  await page.locator(".answer-field textarea").waitFor({ timeout: 2000 });
  const journal = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith("kalo-outbox-v3:")))));
  assert.equal(journal.items.filter(item => item.action.type === "continueLearn").length, 1, "Doppeltipp erzeugt nur einen Befehl");
  const nextId = journal.items[0].action.nextSessionId;
  assert.notEqual(nextId, sessionId);
  const prompt = await page.locator("#prompt").innerText();
  const correct = await page.evaluate(async prompt => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    return workspace.decks[0].cards.find(card => card.front === prompt).back;
  }, prompt);
  await page.locator(".answer-field textarea").fill(correct);
  await page.getByRole("button", { name: "Prüfen", exact: true }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith("kalo-outbox-v3:")))).items.length === 2);
  await page.reload(); await page.waitForLoadState("networkidle");
  await page.locator(".continue-card").first().click();
  await page.locator(".answer-field textarea").waitFor();
  assert.notEqual(await page.locator("#prompt").innerText(), prompt, "die offline gespeicherte Antwort bleibt nach Neustart übernommen");
  await page.unroute("**/api/workspace", offline);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await until(page, async nextId => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    return workspace.session.id === nextId && workspace.session.cursor === 1;
  }, "beide Antworten sind im Konto", nextId);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith("kalo-outbox-v3:")))).items.length === 0);
});

await scenario("Erster Start: drei Wege und Beispielset", phone, async page => {
  for (const way of ["Aus Unterlagen mit ChatGPT", "Liste importieren", "Selbst schreiben"]) assert.equal(await page.getByText(way).count(), 1, way);
  await page.getByRole("button", { name: "Beispielset ausprobieren" }).click();
  await page.waitForSelector("text=Beispiel: Rechnungswesen Grundlagen");
});

await scenario("Kartenmodus: Wischen in beide Richtungen und Pfeile", { width: 1280, height: 860 }, async page => {
  await save(page, "Wischtest", vocabulary);
  await openDeck(page, "Wischtest");
  await page.locator("button.mode[data-mode=cards]").click();
  await page.waitForSelector(".flashcard");
  const counter = () => page.locator(".card-position").innerText();
  const box = await page.locator(".flashcard").boundingBox();
  const y = box.y + box.height / 2;
  const drag = async (from, to) => {
    await page.mouse.move(from, y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(from + (to - from) * i / 8, y);
    await page.mouse.up(); await page.waitForTimeout(700);
  };
  assert.match(await counter(), /^1 von 5/);
  await drag(box.x + box.width - 40, box.x + 20);
  assert.match(await counter(), /^2 von 5/, "nach links");
  await drag(box.x + 30, box.x + box.width + 40);
  assert.match(await counter(), /^3 von 5/, "nach rechts");
  assert.equal(await page.getByRole("button", { name: /Noch nicht/ }).count(), 1);
  assert.equal(await page.getByRole("button", { name: /Kann ich/ }).count(), 1);
});

await scenario("Kartenmodus: Stern, Pfeiltasten und mehrfach zurück vom Ergebnis", { width: 320, height: 700 }, async page => {
  await save(page, "Rückweg", vocabulary.slice(0, 2));
  await openDeck(page, "Rückweg");
  await page.locator(".mode[data-mode=cards]").click();
  await page.locator(".flashcard").waitFor();
  const at = n => page.waitForFunction(n => document.querySelector(".card-position")?.textContent === n + " von 2", n);
  const star = page.locator(".card-star");
  await star.click();
  await page.locator('.card-star[aria-pressed="true"]').waitFor();
  assert.ok(await page.locator(".learn-head").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await page.keyboard.press("ArrowLeft");
  await at(2);
  await page.keyboard.press("ArrowRight");
  await page.getByRole("heading", { name: "Set durchgesehen" }).waitFor();
  await page.locator(".learn-head [aria-label=Rückgängig]").click();
  await page.locator(".card-dock [aria-label=Rückgängig]").click();
  await at(1);
  assert.ok(await page.locator(".card-dock [aria-label=Rückgängig]").isDisabled());
  await until(page, async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    return workspace.decks[0].cards[0].starred && !workspace.lastSort && !Object.keys(workspace.reviews).length;
  }, "nur der Stern bleibt gespeichert");
});

await scenario("Beispiele: Lösung ausgeblendet, Lückentext, nach dem Umdrehen voll", phone, async page => {
  await save(page, "Beispiele", vocabulary);
  await openDeck(page, "Beispiele");
  await page.locator("button.mode[data-mode=cards]").click();
  await page.waitForSelector(".flashcard");
  await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).first().click();
  await page.waitForSelector(".examples-copy");
  const before = await page.locator(".example-lines").innerText();
  assert.ok(before.includes("paid the ___") && !/invoice/i.test(before), "vor dem Antworten ausgeblendet");
  await page.getByRole("button", { name: /Lückentext-Karte/ }).first().click();
  await page.waitForSelector("text=Als Karte gespeichert");
  await page.getByRole("button", { name: "Beispiele schliessen" }).click();
  await page.waitForTimeout(300);
  await page.locator("button.card-flip").first().click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).first().click();
  await page.waitForSelector(".example-lines");
  assert.ok((await page.locator(".example-lines").innerText()).includes("paid the invoice"), "nach dem Umdrehen voller Satz");
});

await scenario("Beispiele: schnell geöffnet, während die Karte noch hereinkommt", phone, async page => {
  await save(page, "Schnell", [vocabulary[0], vocabulary[0]].map((card, i) => ({ ...card, back: card.back + (i || ""), examples: card.examples + "\n" + card.examples })));
  await openDeck(page, "Schnell");
  await page.locator(".mode[data-mode=learn]").click();
  await page.locator(".question").waitFor();
  // The card still grows, so its width changes after the window was opened. It pauses halfway, as on a busy phone: a
  // window that only measures again when its own size changed would stop there and stay too small.
  await page.evaluate(() => {
    document.querySelector(".question").animate([{ transform: "scale(.8)" }, { transform: "scale(.8)", offset: .6 }, { transform: "scale(1)" }], { duration: 900 });
    document.querySelector(".examples-button").click();
  });
  await page.waitForSelector(".examples-dialog[open]");
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(".example-lines li").count(), 2, "derselbe Satz steht nur einmal da");
  const [card, sheet] = await Promise.all([page.locator(".question").boundingBox(), page.locator(".examples-dialog").boundingBox()]);
  assert.ok(Math.abs(card.width - sheet.width) < 2, "das Fenster hat am Schluss die Breite der Karte: " + sheet.width + " statt " + card.width);
  await page.getByRole("button", { name: "Beispiele schliessen" }).click();
  await page.waitForSelector(".examples-dialog", { state: "detached" });
});

await scenario("Lernen: Wörter, Wischen folgt dem Finger, Beispiel nach falscher Antwort", phone, async page => {
  await save(page, "Lernen", vocabulary);
  await openDeck(page, "Lernen");
  await page.locator("button.mode", { hasText: "Lernen" }).click();
  await page.waitForSelector("#prompt");
  let example = false;
  for (let i = 0; i < 6 && !example; i++) {
    const prompt = await page.locator("#prompt").innerText();
    const right = vocabulary.find(card => card.front === prompt)?.back ?? "";
    await page.locator(".answer").filter({ hasNotText: right }).first().click();
    await page.waitForTimeout(400);
    example = await page.locator(".answer-example").count() > 0;
    if (!example) { await page.getByRole("button", { name: "Weiter" }).click(); await page.waitForTimeout(400); }
  }
  assert.ok(example, "Beispiel nach falscher Antwort");
  const panel = await page.locator(".question").boundingBox();
  await page.mouse.move(panel.x + 200, panel.y + 30); await page.mouse.down();
  await page.mouse.move(panel.x + 260, panel.y + 30, { steps: 5 });
  assert.match(await page.locator(".question").evaluate(element => element.style.transform), /translateX\(60/, "folgt dem Finger");
  await page.mouse.move(panel.x + 330, panel.y + 30, { steps: 5 }); await page.mouse.up();
  await page.waitForTimeout(500);
  assert.equal(await page.locator(".answer[data-result]").count(), 0, "Wischen geht weiter");
});

await scenario("Navigation: Zurück führt in den Tab, Menü im Set", phone, async page => {
  await save(page, "Navigation", vocabulary);
  await page.getByRole("button", { name: "Sets", exact: true }).click();
  await page.locator(".deck-tile").first().click();
  await page.getByRole("button", { name: "Zurück zu Sets" }).click();
  await page.waitForSelector(".sets-view");
  await page.locator(".deck-tile").first().click();
  await page.locator(".more-menu summary").click();
  assert.equal(await page.locator(".more-list button").count(), 3, "ohne Lernstand kein «Set neu starten»");
  // A tap on plain content next to the menu, not on a control below it.
  const heading = await page.locator(".page-head h1").boundingBox();
  await page.mouse.click(heading.x + 4, heading.y + 4);
  assert.equal(await page.locator(".more-menu").evaluate(element => element.open), false, "schliesst bei Tipp daneben");
});

await scenario("320 px: kein Querscrollen, Modi als Zeilen", { width: 320, height: 640 }, async page => {
  await save(page, "Rechnungswesen Grundlagen für die Abschlussprüfung", vocabulary);
  await openDeck(page);
  await page.waitForSelector(".study-modes");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  const tile = page.locator(".study-modes .mode", { hasText: "Wiederholen" });
  assert.ok(await tile.evaluate(element => element.scrollWidth <= element.clientWidth + 1), "«Wiederholen» passt");
});

await scenario("Gemischtes Wiederholen: Hilfe und Lückentext bleiben im richtigen Set", phone, async page => {
  await save(page, "Gemischt A", [vocabulary[0]]);
  await save(page, "Gemischt B", [vocabulary[1]]);
  const original = await page.evaluate(async () => {
    const post = async action => {
      const response = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      if (!response.ok) throw new Error("Testvorbereitung fehlgeschlagen: " + response.status);
    };
    const { workspace } = await (await fetch("/api/workspace")).json();
    for (const deck of workspace.decks) for (const card of deck.cards) {
      await post({ type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: false });
    }
    const latest = (await (await fetch("/api/workspace")).json()).workspace;
    for (const review of Object.values(latest.reviews)) review.due = new Date(Date.now() - 1000).toISOString();
    await post({ type: "restore", data: latest });
    return workspace.decks;
  });
  const lookups = [];
  await page.route("**/api/explain", async route => {
    lookups.push(route.request().postDataJSON());
    await route.fulfill({ json: { front: { term: "", meanings: [] }, back: { term: "", meanings: [] } } });
  });
  // The installed app shows the open reviews on its icon.
  await page.addInitScript(() => { navigator.setAppBadge = async count => { window.testBadge = count; }; });
  await page.reload();
  await page.waitForFunction(() => window.testBadge === 2);
await page.waitForLoadState("networkidle");
  await page.locator(".due-alert").click();
  const seen = new Set();
  for (let i = 0; i < 2; i++) {
    await page.waitForSelector("#prompt");
    const prompt = await page.locator("#prompt").innerText();
    const deck = original.find(deck => deck.cards[0].front === prompt);
    assert.ok(deck, "Frage gehört zu einem der beteiligten Sets");
    seen.add(deck.id);
    await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).click();
    await page.waitForSelector(".examples-dialog[open]");
    await page.waitForFunction(() => !document.querySelector(".explain-loading"));
    assert.deepEqual(lookups.at(-1), { deckId: deck.id, cardId: deck.cards[0].id }, "Wörterbuch verwendet das tatsächliche Set (Karte " + (i + 1) + ", Anfrage " + JSON.stringify(lookups.at(-1)) + ")");
    await page.locator(".example-lines .text-button").first().click();
    await page.waitForSelector("text=Als Karte gespeichert");
    await page.getByRole("button", { name: "Beispiele schliessen" }).click();
    await page.waitForSelector(".examples-dialog", { state: "detached" });
    await page.getByRole("button", { name: "Antwort aufdecken" }).click();
    await page.locator('.dock-main button[data-grade="3"]').click();
    // Ratings are stored asynchronously in the local journal; wait for the next question before reading it.
    if (i === 0) await page.waitForFunction(previous => {
      const question = document.querySelector("#prompt");
      return question && question.textContent !== previous;
    }, prompt);
  }
  assert.equal(seen.size, 2);
  const saved = await page.evaluate(async () => (await (await fetch("/api/workspace")).json()).workspace.decks);
  assert.ok(saved.every(deck => deck.cards.length === 2), "jedes Set bekommt nur seine eigene Lückentext-Karte");
});

await scenario("Wisch-Demo: Berührung beendet die Demo vollständig", phone, async page => {
  await save(page, "Demo", vocabulary);
  await page.evaluate(() => localStorage.removeItem("kalo-swipe-demo"));
  await openDeck(page, "Demo");
  await page.locator("button.mode[data-mode=cards]").click();
  await page.waitForSelector('.card-stage[data-demo="true"]');
  await page.locator("button.card-flip").first().click({ force: true });
  assert.equal(await page.locator(".card-stage").evaluate(element => element.dataset.demo), undefined, "die nächste Kartenfrage bleibt nach Unterbrechen nicht ausgeblendet");
});

await scenario("Feinschliff: Kreis mittig, kein Leuchten, Dialog dunkelt Leiste ab, kein blauer Ring nach Tippen", phone, async page => {
  await save(page, "Schliff", vocabulary);
  await openDeck(page, "Schliff");
  await page.locator("button.mode[data-mode=cards]").click();
  await page.waitForSelector(".flashcard");
  assert.equal(await page.getByText("Wischen: links noch nicht").count(), 0, "kein Erklärsatz mehr");
  assert.equal(await page.locator(".progress-line > i").evaluate(element => getComputedStyle(element).boxShadow), "none", "kein Leuchten");
  // Going through the whole set rates every card; starting over asks first.
  for (let i = 0; i < 5; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(650); }
  assert.equal(await edge(page), false);
  await page.getByRole("button", { name: "Set neu starten" }).click();
  await page.waitForSelector(".sheet-dialog[open]");
  await page.waitForFunction(() => document.querySelector(".edge-dim"), undefined, { timeout: 2000 });
  const strip = await page.locator(".edge-dim").evaluate(element => { const box = element.getBoundingClientRect(); return [box.top, box.left, box.width]; });
  assert.deepEqual(strip, [0, 0, phone.width], "der Streifen unter der Statusleiste dunkelt mit ab");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  assert.notEqual(outline, "solid", "kein blauer Ring nach Tippen");
  await page.locator(".sheet-dialog").getByRole("button", { name: "Abbrechen" }).click();
  await page.locator(".sheet-dialog").waitFor({ state: "detached" });
  assert.equal(await edge(page), false, "Farbe kommt zurück");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.getByRole("button", { name: "Statistik" }).click();
  await page.waitForSelector(".mastery-list .mastery-ring");
  const centre = await page.locator(".mastery-list .mastery-ring").first().evaluate(element => {
    const number = element.querySelector(":scope > span");
    number.textContent = "67";
    const ring = element.getBoundingClientRect(), text = number.firstChild ? (() => { const range = document.createRange(); range.selectNodeContents(number); return range.getBoundingClientRect(); })() : number.getBoundingClientRect();
    return [Math.abs(ring.left + ring.width / 2 - (text.left + text.width / 2)), Math.abs(ring.top + ring.height / 2 - (text.top + text.height / 2))];
  });
  assert.ok(centre[0] < 2 && centre[1] < 3, "Zahl mittig im Kreis: " + centre);
}, { touch: true });

await scenario("Lernleiste: startet und setzt leer fort, Lernstand bleibt und neue Antworten füllen sie", phone, async page => {
  await save(page, "Leiste", vocabulary.slice(0, 2));
  const seeded = await page.evaluate(async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    for (const card of workspace.decks[0].cards) workspace.progress[card.id + ":front"] = { seen: true, streak: 1, missed: false };
    const response = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { type: "restore", data: workspace } }) });
    if (!response.ok) throw new Error("Lernstand vorbereiten fehlgeschlagen");
    return workspace.progress;
  });
  const workspace = () => page.evaluate(async () => (await (await fetch("/api/workspace")).json()).workspace);
  const width = () => page.locator(".learn-progress .progress-line > i").evaluate(element => parseFloat(element.style.width));
  await page.reload(); await page.waitForLoadState("networkidle");
  await openDeck(page, "Leiste");
  await page.locator("button.mode", { hasText: "Lernen" }).click();
  await page.waitForSelector("#prompt");
  assert.equal(await width(), 0, "gespeicherte Stufen füllen die neue Leiste nicht");
  const fill = await page.locator(".learn-progress .progress-line > i").evaluate(element => getComputedStyle(element).backgroundColor);
  const text = await page.evaluate(() => getComputedStyle(document.body).color);
  assert.equal(fill, text, "eine Füllung in Textfarbe");
  assert.deepEqual((await workspace()).progress, seeded, "Start ändert den Lernstand nicht");

  const before = await width();
  await page.locator(".answer-field textarea").fill("falsch");
  await page.getByRole("button", { name: "Prüfen" }).click();
  const saved = page.waitForResponse(response => response.url().endsWith("/api/workspace") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await saved;
  await page.waitForSelector("#prompt");
  assert.ok(await width() >= before, "ein Fehler lässt die Leiste nicht zurücklaufen");
  const afterAnswer = await workspace();
  await page.getByRole("button", { name: "Lernen unterbrechen" }).click();
  await page.getByRole("button", { name: /Weitermachen/ }).click();
  await page.waitForSelector("#prompt");
  const resumed = await workspace();
  assert.deepEqual(resumed.progress, afterAnswer.progress);
  assert.equal(resumed.session.cursor, afterAnswer.session.cursor, "Fortsetzen erhält die Kartenposition");
  assert.equal(await width(), 0, "auch beim Fortsetzen ist die Leiste leer");

  const prompt = await page.locator("#prompt").innerText();
  await page.locator(".answer-field textarea").fill(vocabulary.find(card => card.front === prompt).back);
  const resumedWidth = await width();
  await page.getByRole("button", { name: "Prüfen" }).click();
  await page.waitForFunction(old => parseFloat(document.querySelector(".learn-progress .progress-line > i").style.width) > old, resumedWidth);
});

await scenario("Vorschau: schnelle Tipps am Rand und Umdrehen unterbrechen keine zukünftigen Wechsel", phone, async page => {
  await save(page, "Schnelle Vorschau", vocabulary.slice(0, 2));
  await openDeck(page);
  const count = page.locator(".preview-count");
  const next = page.getByRole("button", { name: "Nächste Karte", exact: true });
  const previous = page.getByRole("button", { name: "Vorherige Karte", exact: true });
  await next.dblclick({ delay: 55 });
  await page.waitForFunction(() => document.querySelector(".preview-count")?.textContent === "2 / 2");
  await previous.dblclick({ delay: 55 });
  await page.waitForFunction(() => document.querySelector(".preview-count")?.textContent === "1 / 2");
  await page.locator(".preview-card").evaluate(element => {
    document.querySelector('.preview-controls button[aria-label="Nächste Karte"]').click(); element.click();
  });
  await page.waitForFunction(() => document.querySelector(".preview-card")?.dataset.side === "back");
  assert.equal(await count.innerText(), "1 / 2");
  await next.click();
  await page.waitForFunction(() => document.querySelector(".preview-count")?.textContent === "2 / 2");
});

await scenario("Vorlesen: erster Tipp klappt trotz spät geladener Stimmen, Sprache pro Set und Seite in den Lernoptionen", phone, async page => {
  await page.addInitScript(() => {
    window.reviewUtterances = [];
    window.reviewVoices = [];
    const voices = [{ lang: "de-CH", localService: true }, { lang: "en-GB", localService: false }, { lang: "en-US", localService: true }];
    const synth = Object.assign(new EventTarget(), { cancel() {}, getVoices: () => window.reviewVoices, speak: utterance => window.reviewUtterances.push(utterance) });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: class { constructor(text) { this.text = text; } } });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
    window.loadVoices = () => { window.reviewVoices = voices; synth.dispatchEvent(new Event("voiceschanged")); };
  });
  await save(page, "Vorlesen", [{ front: "die Rechnung", back: "invoice" }]);
  await openDeck(page, "Vorlesen");
  const preview = page.locator(".preview-card");
  await preview.click();
  await page.waitForFunction(() => document.querySelector(".preview-card")?.dataset.side === "back");
  const speak = page.getByRole("button", { name: "Vorlesen", exact: true });
  assert.equal(await speak.count(), 0, "ohne Stimme kein Knopf");
  await page.evaluate(() => window.loadVoices());
  await speak.click();
  assert.deepEqual(await page.evaluate(() => [window.reviewUtterances.length, window.reviewUtterances[0].voice.localService, window.reviewUtterances[0].lang]), [1, true, "en-US"]);
  assert.equal(await page.locator(".preview select, .card-face select").count(), 0, "keine Sprachwahl auf der Karte");
  await page.getByRole("button", { name: /^Lernoptionen/ }).click();
  const back = page.getByRole("combobox", { name: "Rückseite vorlesen" });
  assert.equal(await back.locator("option[value=fr-CH]").evaluate(option => option.disabled), true, "keine Remote-Stimme als Ersatz");
  await back.selectOption("de-CH");
  assert.equal(await page.getByRole("combobox", { name: "Vorderseite vorlesen" }).inputValue(), "auto", "gilt nur für diese Seite");
  await page.locator("dialog[open]").getByRole("button", { name: "Schliessen" }).click();
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await speak.click();
  assert.equal(await page.evaluate(() => window.reviewUtterances.at(-1).lang), "de-CH");
  await page.getByRole("button", { name: "Kartenmodus im Vollbild" }).click();
  await page.locator("button.card-flip").click();
  await page.waitForFunction(() => document.querySelector(".card-face")?.classList.contains("back"));
  await page.locator(".learn").getByRole("button", { name: "Vorlesen", exact: true }).click();
  assert.equal(await page.evaluate(() => window.reviewUtterances.at(-1).lang), "de-CH", "gilt auch im Vollbild");
  await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("kalo-speech:")).forEach(key => localStorage.removeItem(key)));
});

await scenario("Zuordnen: blockierendes erstes Paar wird ersetzt; unmögliche Auswahl erklärt sich", phone, async page => {
  await save(page, "Paare", [{ front: "A", back: "B" }, { front: "A", back: "C" }, { front: "B", back: "D" }]);
  await openDeck(page);
  await page.evaluate(() => { Math.random = () => 0.999999; });
  await page.locator(".mode", { hasText: "Zuordnen" }).click();
  await startMatch(page);
  assert.equal(await page.locator(".match-tile").count(), 4);
  await page.getByRole("button", { name: "Zurück zum Set" }).click();
  await save(page, "Keine Paare", [{ front: "Gleich", back: "gleich" }, { front: "Identisch", back: "identisch" }]);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await openDeck(page, "Keine Paare");
  await page.locator(".mode", { hasText: "Zuordnen" }).click();
  await page.getByRole("heading", { name: "Keine eindeutigen Paare" }).waitFor();
  await page.getByRole("button", { name: "Zum Set", exact: true }).click();
  await page.waitForSelector(".deck-preview");
});

await scenario("Quizlet-Runde: Vorschaukarte, Gruppen, richtige Antwort geht von selbst weiter", phone, async page => {
  await save(page, "Vorschau", vocabulary);
  await openDeck(page);
  const preview = page.locator(".preview-card");
  assert.equal((await preview.innerText()).split("\n")[0], "die Rechnung");
  await preview.click();
  await page.waitForFunction(() => document.querySelector(".preview-card")?.textContent?.includes("invoice"));
  await page.getByRole("button", { name: "Nächste Karte" }).click();
  await page.waitForFunction(() => document.querySelector(".preview-count")?.textContent === "2 / 5");
  assert.equal(await page.locator(".card-rows li").count(), 5, "alle Karten in einer Liste");
  await page.locator(".mode.lead").click();
  await page.waitForSelector("#prompt");
  const prompt = await page.locator("#prompt").innerText();
  const answer = vocabulary.find(card => card.front === prompt)?.back;
  await page.locator(".answer", { hasText: answer }).click();
  await page.waitForSelector(".answer[data-result=correct]");
  assert.ok(await page.locator(".next-button[data-auto]").count(), "Weiter füllt sich");
  // No tap needed: the next question arrives by itself.
  await page.waitForFunction(old => document.querySelector("#prompt")?.textContent !== old, prompt, { timeout: 4000 });
  const next = await page.locator("#prompt").innerText();
  const wrong = await page.locator(".answer").filter({ hasNotText: vocabulary.find(card => card.front === next)?.back }).first();
  await wrong.click();
  await page.waitForSelector(".answer[data-result=missed]");
  await page.waitForTimeout(1600);
  assert.equal(await page.locator("#prompt").innerText(), next, "nach einem Fehler wartet die Frage auf «Weiter»");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.waitForFunction(old => document.querySelector("#prompt")?.textContent !== old, next);
});

await scenario("Zuordnen: Paare finden, Strafzeit, Bestzeit bleibt", phone, async page => {
  await save(page, "Spiel", vocabulary);
  await openDeck(page);
  await page.locator(".mode", { hasText: "Zuordnen" }).click();
  await page.getByRole("button", { name: "Spiel starten" }).click();
  // 3, 2, 1 in about a second. The clock stands still and the tiles stay empty until it is over.
  const started = Date.now();
  await page.locator(".match-count", { hasText: "3" }).waitFor();
  assert.equal(await page.locator(".match-tile").count(), 10);
  assert.equal((await page.locator(".match-tile").allInnerTexts()).join(""), "", "die Wörter kommen erst mit der Zeit");
  assert.equal(await page.locator(".learn-time").innerText(), "0.0 s");
  await page.locator(".match-count", { hasText: "1" }).waitFor();
  await page.locator(".match-count").waitFor({ state: "detached" });
  assert.ok(Date.now() - started < 2500, "der Countdown ist kurz: " + (Date.now() - started) + " ms");
  const pairs = Object.fromEntries(vocabulary.flatMap(card => [[card.front, card.back], [card.back, card.front]]));
  const texts = await page.locator(".match-tile").allInnerTexts();
  await page.locator(".match-tile", { hasText: texts[0] }).click();
  await page.locator(".match-tile").filter({ hasText: texts.find(text => text !== texts[0] && pairs[texts[0]] !== text) }).first().click();
  await page.waitForSelector(".learn-time[data-penalty]");
  await page.waitForTimeout(600);
  for (const text of texts) {
    const tile = page.locator(".match-tile:not([disabled])").filter({ hasText: new RegExp("^" + text + "$") });
    if (!await tile.count()) continue;
    await tile.click();
    await page.locator(".match-tile:not([disabled])").filter({ hasText: new RegExp("^" + pairs[text] + "$") }).click();
  }
  await page.getByRole("heading", { name: "Erste Bestzeit" }).waitFor();
  assert.ok(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith("kalo-match-best:"))), "Bestzeit gespeichert");
  await page.getByRole("button", { name: "Zum Set", exact: true }).click();
  await page.locator(".mode[data-mode=match]", { hasText: /\d\.\d s/ }).waitFor();
});

// Kalo has one look, Graphit dark: an old saved Indigo design, a Hell/System choice and a light system setting
// must still show Graphit, on the first server render, after the client cleans up and after another reload.
for (const [label, viewport, appearance] of [["Handy", phone, "light"], ["Desktop", { width: 1280, height: 860 }, "system"]]) {
  await scenario("Nur Graphit dunkel (" + label + "): helles System, alte Wahl «" + appearance + "» und «Bisherig», auch nach Reload", viewport, async page => {
    const look = () => page.evaluate(() => ({
      scheme: getComputedStyle(document.documentElement).colorScheme,
      page: getComputedStyle(document.body).backgroundColor,
      ink: getComputedStyle(document.body).color,
      bar: [...document.querySelectorAll('meta[name="theme-color"]')].map(meta => meta.getAttribute("content")).join(),
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute("href"),
      icons: [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(link => link.getAttribute("href")),
      design: document.documentElement.dataset.design ?? null,
      cookie: document.cookie,
    }));
    const graphite = (state, where) => {
      assert.equal(state.scheme, "dark", where + ": color-scheme dunkel");
      assert.equal(state.page, "rgb(22, 21, 19)", where + ": Graphit-Hintergrund");
      assert.equal(state.ink, "rgb(239, 233, 222)", where + ": heller Text");
      assert.equal(state.bar, "#161513", where + ": Statusleiste Graphit");
      assert.equal(state.manifest, "/kalo-brown.webmanifest", where + ": Graphit-Manifest");
      assert.ok(state.icons.length && state.icons.every(href => href.startsWith("/kalo-gesicht-")), where + ": Graphit-Symbole");
      assert.equal(state.design, null, where + ": kein Designattribut");
    };
    // signIn already loaded the app once; put the old choices back as an old device would have them.
    await page.context().addCookies([{ name: "kalo-appearance", value: appearance, url: BASE }, { name: "kalo-design", value: "classic", url: BASE }]);
    await page.reload({ waitUntil: "domcontentloaded" });
    graphite(await look(), "beim Laden");
    await page.waitForLoadState("networkidle");
    const settled = await look();
    graphite(settled, "nach dem Start");
    assert.ok(!/kalo-(appearance|design)=/.test(settled.cookie), "alte Wahl gelöscht");
    await page.reload();
    await page.waitForLoadState("networkidle");
    graphite(await look(), "nach Reload");
    if (process.env.KALO_SHOTS) await page.screenshot({ path: process.env.KALO_SHOTS + "/home-" + label + ".png" });
    await page.getByRole("button", { name: "Profil", exact: true }).click();
    await page.getByRole("button", { name: "Einstellungen" }).click();
    await page.getByRole("heading", { name: "Einstellungen" }).waitFor();
    for (const text of ["Darstellung", "Farbschema", "Bisherig", "Design"]) assert.equal(await page.getByText(text, { exact: true }).count(), 0, "keine Wahl " + text);
    assert.equal(await page.locator('input[name="appearance"], input[name="design"]').count(), 0, "keine Design- oder Farbschema-Auswahl");
    assert.equal(await page.getByRole("heading", { name: "Lernen" }).count(), 1, "übrige Einstellungen bleiben");
    graphite(await look(), "Einstellungen");
    if (process.env.KALO_SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: process.env.KALO_SHOTS + "/settings-" + label + ".png" }); }
  }, { colorScheme: "light", cookies: [{ name: "kalo-appearance", value: appearance }, { name: "kalo-design", value: "classic" }] });
}


await scenario("Kartenmodus: Karte folgt schräg, Zähler leuchtet kurz und ist sonst weiss, Set neu starten", phone, async page => {
  await save(page, "Schräg", vocabulary);
  await openDeck(page, "Schräg");
  await page.locator("button.mode[data-mode=cards]").click();
  const card = page.locator(".flashcard"); await card.waitFor();
  await page.waitForTimeout(500);
  const box = await card.boundingBox();
  const x = box.x + 120, y = box.y + box.height * .6;
  const offset = () => page.evaluate(() => { const style = document.querySelector(".flashcard").closest("[style*='--drag']").style; return [parseFloat(style.getPropertyValue("--drag")), parseFloat(style.getPropertyValue("--drag-y"))]; });
  const color = index => page.locator(".sort-count").nth(index).evaluate(element => getComputedStyle(element).color);
  const white = await page.locator(".learn-head h1").evaluate(element => getComputedStyle(element).color);
  assert.deepEqual([await color(0), await color(1)], [white, white], "Zähler in der Textfarbe");
  // Straight up only plays with the card.
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + i, y - i * 22);
  assert.deepEqual((await offset()).map(Math.round), [8, -176], "folgt dem Finger 1:1 nach oben");
  await page.mouse.up(); await page.waitForTimeout(900);
  assert.match(await page.locator(".card-position").innerText(), /1 von 5/, "nach oben bewertet nichts");
  // Up and to the right rates «Kann ich» and leaves that way.
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(x + i * 20, y - i * 14); await page.waitForTimeout(12); }
  await page.mouse.up(); await page.waitForTimeout(70);
  const [dx, dy] = await offset();
  assert.ok(dx > 160 && dy < -112 && Math.abs(dy / dx) > .4, "fliegt nach oben rechts weiter: " + dx + ", " + dy);
  await page.waitForFunction(white => getComputedStyle(document.querySelectorAll(".sort-count")[1]).color !== white, white);
  await page.waitForTimeout(1500);
  assert.equal(await color(1), white, "nach dem Aufleuchten wieder weiss");
  assert.equal(await page.locator(".sort-count").nth(1).innerText(), "1");
  await page.getByRole("button", { name: "Rückgängig" }).click(); await page.waitForTimeout(900);
  assert.equal(await page.locator(".sort-count").nth(1).innerText(), "0", "Rückgängig zählt zurück");
  for (let i = 0; i < 5; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(650); }
  await page.getByRole("button", { name: "Set neu starten" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Neu starten", exact: true }).click();
  await page.waitForFunction(() => /1 von 5/.test(document.querySelector(".card-position")?.textContent ?? ""));
  assert.deepEqual(await page.locator(".sort-count").allInnerTexts(), ["0", "0"]);
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  assert.equal(Object.keys(workspace.reviews).length, 0, "alle Karten sind wieder neu");
  assert.ok(Object.values(workspace.stats.days)[0].points > 0, "Punkte bleiben");
});

await scenario("Kartenmodus: eine andere Auswahl startet ihren eigenen Durchgang", phone, async page => {
  await save(page, "Auswahl", vocabulary);
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  const deck = workspace.decks[0]; const ids = deck.cards.map(card => card.id);
  for (const cardId of ids.slice(0, 2)) await post(page, { type: "star", deckId: deck.id, cardId, starred: true });
  await post(page, { type: "cardPass", deckId: deck.id, direction: "front", filter: "all", order: ids, index: 2, known: ids.slice(0, 2), later: [], done: false });
  await page.reload(); await page.waitForLoadState("networkidle");
  await openDeck(page, "Auswahl");
  const options = page.getByRole("button", { name: /^Lernoptionen/ });
  assert.match(await options.innerText(), /Alle Karten · Vorderseite zuerst/, "zeigt die Auswahl schon vor dem Öffnen");
  await options.click();
  await page.getByText("Markierte 2", { exact: true }).click();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  assert.ok(await options.evaluate(element => element === document.activeElement), "der Fokus kehrt zum Knopf zurück");
  assert.match(await options.innerText(), /Markierte Karten/);
  await page.locator("button.mode[data-mode=cards]").click();
  assert.match(await page.locator(".card-position").innerText(), /1 von 2/);
  await page.locator(".card-star").click();
  await page.waitForFunction(() => document.querySelector(".card-position")?.textContent === "1 von 1");
  await page.locator(".card-star").click();
  await page.getByText("Keine markierten Karten mehr").waitFor();
  assert.equal(await page.locator(".donut").count(), 0, "ohne Karten kein Ergebnis");
});

await scenario("Korrektur: Tippfehler zählen als richtig und zeigen die Schreibweise, streng nicht", phone, async page => {
  await save(page, "Korrektur", [{ front: "das Unternehmen", back: "l'entreprise" }]);
  await openDeck(page, "Korrektur");
  const cram = async typed => {
    await page.locator("button.mode", { hasText: "Pauken" }).click();
    await page.locator(".answer-zone input, .answer-zone textarea").fill(typed);
    await page.getByRole("button", { name: "Prüfen" }).click();
  };
  await cram("lentrprise");
  const line = page.locator(".answer-line");
  await line.waitFor();
  assert.equal(await line.getAttribute("data-result"), "correct");
  assert.match(await line.innerText(), /l'entreprise/, "steht richtig geschrieben da");
  assert.deepEqual(await line.locator("mark").allInnerTexts(), ["'", "e"]);
  await page.waitForTimeout(1500);
  assert.ok(await line.isVisible(), "länger als bei einer fehlerfreien Antwort, sonst liest es niemand");
  await page.getByText("1 von 1").first().waitFor();
  await page.getByRole("button", { name: "Zurück zum Set" }).or(page.getByRole("button", { name: "Zum Set" })).first().click();

  await page.getByRole("button", { name: /^Lernoptionen/ }).click();
  await page.locator(".switch-row", { hasText: "Streng korrigieren" }).click();
  await page.waitForFunction(async () => (await (await fetch("/api/workspace")).json()).workspace.decks[0].strict === true);
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await page.reload(); await page.waitForLoadState("networkidle");
  await openDeck(page, "Korrektur");
  assert.match(await page.getByRole("button", { name: /^Lernoptionen/ }).innerText(), /streng/);
  await cram("lentrprise");
  await page.getByRole("button", { name: "Meine Antwort war sinngemäss richtig" }).waitFor();
  assert.equal(await page.locator(".answer-line[data-result=incorrect]").count(), 1);
});

await scenario("Korrektur zeigt die passende alternative Schreibweise", phone, async page => {
  await save(page, "Alternativen", [{ front: "die Frist", back: "time limit", backAliases: ["deadline"] }]);
  await openDeck(page, "Alternativen");
  await page.locator("button.mode", { hasText: "Pauken" }).click();
  await page.locator(".answer-zone textarea").fill("deadlin");
  await page.getByRole("button", { name: "Prüfen" }).click();
  const line = page.locator(".answer-line[data-result=correct]");
  assert.match(await line.innerText(), /deadline/);
  assert.equal(await line.locator("mark").innerText(), "e");
  assert.match(await page.locator(".answer-note").innerText(), /time limit/);
});

await scenario("Vor der Prüfung kommt alles nochmals, auch was erst später fällig wäre", phone, async page => {
  await save(page, "Recht", vocabulary);
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  const deck = workspace.decks[0], day = 864e5, at = offset => new Date(Date.now() + offset * day).toISOString();
  const inDays = days => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(Date.now() + days * day);
  const reviews = Object.fromEntries(deck.cards.map(card => [card.id + ":front", { cardId: card.id + ":front", due: at(40), lastReview: at(-9), stability: 40, stabilityFast: 40, difficulty: 5,
    scheduledDays: 49, scheduleStatus: "review", reps: 3, lapses: 0, state: 2, introduced: "2026-11-03" }]));
  await post(page, { type: "restore", data: { ...workspace, reviews, decks: [{ ...deck, examDate: inDays(6) }] } });
  await page.reload(); await page.waitForLoadState("networkidle");
  assert.equal(await page.locator(".due-alert").count(), 0, "sechs Tage vorher noch nichts");
  assert.match(await page.locator(".daily-done").innerText(), /Nächste Wiederholung (morgen|am \S+tag|am Mittwoch)$/, "ohne Uhrzeit um Mitternacht");
  await openDeck(page, "Recht");
  assert.equal(await page.locator(".deck-exam").innerText(), "Prüfung in 6 Tagen · alles sitzt", "das Datum bleibt sichtbar, auch wenn nichts offen ist");
  await post(page, { type: "setDeckMeta", deckId: deck.id, examDate: inDays(1) });
  await page.reload(); await page.waitForLoadState("networkidle");
  await page.getByText("Vor der Prüfung auffrischen").waitFor();
  assert.equal(await page.locator(".due-alert-count").innerText(), String(deck.cards.length));
  await openDeck(page, "Recht");
  assert.match(await page.locator("button.mode", { hasText: "Wiederholen" }).innerText(), new RegExp(deck.cards.length + " fällig"));
  assert.equal(await page.locator(".deck-exam").innerText(), "Prüfung morgen · alles sitzt");
});

await scenario("Erinnerung über den Kalender des Handys, Lernzeit in der Statistik, Prüfungstage auf der Set-Seite", phone, async page => {
  await save(page, "Fristen", vocabulary);
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  const zurich = days => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(Date.now() + days * 864e5);
  await post(page, { type: "restore", data: { ...workspace, decks: [{ ...workspace.decks[0], examDate: zurich(2) }],
    stats: { days: { [zurich(0)]: { cards: 30, points: 30, correct: 20, secured: 0, ms: 72 * 60_000 } } } } });
  await page.reload(); await page.waitForLoadState("networkidle");
  await openDeck(page, "Fristen");
  assert.equal(await page.locator(".deck-exam").innerText(), "Prüfung in 2 Tagen · " + Math.ceil(vocabulary.length / 2) + " Karten pro Tag");
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.getByRole("button", { name: "Statistik" }).click();
  assert.equal((await page.locator(".learning-time").innerText()).trim(), "1 h 12 min gelernt");
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await page.getByLabel("Täglich um").selectOption("06:45");
  await page.reload(); await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.getByRole("button", { name: "Einstellungen" }).click();
  assert.equal(await page.getByLabel("Täglich um").inputValue(), "06:45", "die Zeit bleibt gemerkt");
  const file = await page.evaluate(async href => { const response = await fetch(href); return [response.headers.get("content-type"), await response.text()]; },
    await page.getByRole("link", { name: /In den Kalender eintragen/ }).getAttribute("href"));
  assert.match(file[0], /^text\/calendar/);
  assert.match(file[1], /DTSTART:\d{8}T064500\r\n/);
  assert.match(file[1], /RRULE:FREQ=DAILY\r\n/);
  assert.ok(file[1].includes("URL:" + BASE), "der Eintrag öffnet Kalo");
});

await scenario("Probeprüfung: gemischte Fragen, Note am Schluss, Fehler üben", phone, async page => {
  await save(page, "Prüfung", vocabulary);
  await openDeck(page, "Prüfung");
  await page.locator("button.mode", { hasText: "Probeprüfung" }).click();
  await page.getByRole("button", { name: "Prüfung starten" }).click();
  const answers = Object.fromEntries(vocabulary.map(card => [card.front, card.back]));
  for (let i = 0; i < 5; i++) {
    await page.waitForFunction(n => document.querySelector(".learn-progress > span")?.textContent === n + " von 5", i + 1);
    if (i === 2) {
      // The back gesture and even a reload keep the answers.
      await page.goBack();
      await page.reload();
      await page.waitForLoadState("networkidle");
      await openDeck(page, "Prüfung");
      await page.locator("button.mode", { hasText: "Probeprüfung" }).click();
      await page.getByText("2 von 5 beantwortet").waitFor();
      await page.getByRole("button", { name: "Weitermachen" }).click();
      await page.waitForFunction(() => document.querySelector(".learn-progress > span")?.textContent === "3 von 5");
    }
    const right = answers[await page.locator("#prompt").innerText()];
    if (i < 4) {
      const statement = page.locator(".exam-statement");
      const typed = page.locator(".answer-field textarea");
      if (await typed.count()) { await typed.fill(right); await page.getByRole("button", { name: "Weiter", exact: true }).click(); }
      else if (await statement.count()) await page.getByRole("button", { name: await statement.innerText() === right ? "Stimmt" : "Stimmt nicht", exact: true }).click();
      else await page.locator(".answer", { hasText: right }).click();
    }
  }
  assert.equal(await page.locator("[data-result]").count(), 0, "keine Auflösung während der Prüfung");
  await page.getByText("1 Frage noch offen").waitFor();
  await page.getByRole("button", { name: "Abgeben" }).click();
  await page.locator(".exam-grade strong").waitFor();
  assert.equal(await page.locator(".exam-grade strong").innerText(), "5.0");
  // Every question can be read again, right or wrong, down to the last one; the page itself stays where it is.
  assert.equal(await page.locator(".exam-list li").count(), 5, "alle Aufgaben stehen da");
  assert.equal(await page.locator('.exam-list li[data-mark="wrong"]').count(), 1);
  const open = page.locator('.exam-list li[data-mark="wrong"]');
  const asked = (await open.locator("strong").innerText()).replace(/^\d+\. /, "");
  assert.match(await open.locator('[data-role="given"]').innerText(), /Keine/);
  assert.ok((await open.locator('[data-role="answer"]').innerText()).includes(answers[asked]) || await open.locator("p").count(), "die Lösung steht dabei");
  await page.setViewportSize({ width: 375, height: 560 });
  await page.locator(".exam-review").hover();
  await page.mouse.wheel(0, 3000);
  await page.waitForFunction(() => { const list = document.querySelector(".exam-list li:last-child").getBoundingClientRect(), panel = document.querySelector(".exam-review").getBoundingClientRect(); return list.bottom <= panel.bottom + 1; });
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.setViewportSize(phone);
  await page.getByText("Falsch 1", { exact: true }).click();
  assert.equal(await page.locator(".exam-list li").count(), 1, "nur die Fehler");
  await until(page, async () => Object.keys((await (await fetch("/api/workspace")).json()).workspace.reviews).length === 5, "alle fünf Antworten sind im Konto");
  await page.getByRole("button", { name: "Fehler üben" }).click();
  await page.getByText("0 von 1 beantwortet").waitFor();
  await page.getByRole("button", { name: "Lernen unterbrechen" }).click();
  await page.locator(".mode", { hasText: "Note 5.0" }).click();
  await page.getByRole("button", { name: "Letzte Prüfung ansehen" }).click();
  assert.equal(await page.locator(".exam-list li").count(), 5, "die letzte Prüfung lässt sich später nochmals ansehen");
});

await scenario("Leiste: vier Tabs, Finger gleiten, Halten zeigt die letzten Sets", phone, async page => {
  await save(page, "Leiste eins", vocabulary);
  await save(page, "Leiste zwei", vocabulary);
  const tab = name => page.locator(".bottom-dock nav button", { hasText: name });
  const centre = async name => { const box = await tab(name).boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  await page.mouse.move(...await centre("Home")); await page.mouse.down();
  await page.mouse.move(...await centre("Sets"), { steps: 6 }); await page.mouse.up();
  await page.waitForSelector(".sets-view");
  assert.equal(await page.locator(".bottom-dock nav [aria-current=page]").innerText(), "Sets", "Gleiten wechselt den Tab");
  // Many subjects scroll in their own row; the page keeps the width of the phone.
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  for (const [i, subject] of ["Wirtschaft und Gesellschaft", "Kommunikation und Französisch"].entries()) await post(page, { type: "setDeckMeta", deckId: workspace.decks[i].id, subject });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await tab("Sets").click();
  await page.waitForSelector(".subject-chips");
  assert.ok(await page.locator(".main").evaluate(element => element.getBoundingClientRect().width) <= phone.width, "Sets-Tab bleibt so breit wie das Handy");
  await page.locator(".sets-order select").selectOption("title");
  assert.deepEqual(await page.locator(".sets-view .deck-tile .tile-title").allInnerTexts(), ["Leiste eins", "Leiste zwei"], "nach Name");
  await page.mouse.move(...await centre("Sets")); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
  await page.locator(".dock-menu").getByRole("menuitem", { name: "Leiste eins" }).click();
  await page.getByRole("heading", { name: "Leiste eins" }).waitFor();
  await page.locator(".nav-create").click({ button: "right" });
  await page.locator(".dock-menu").getByRole("menuitem", { name: "Liste importieren" }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".dock-menu").count(), 0, "Escape schliesst");
});

await scenario("Gefühl: Druck sofort sichtbar, Set halten, Fenster wegziehen, aktiver Tab scrollt hoch", phone, async page => {
  await save(page, "Halten eins", vocabulary);
  await save(page, "Halten zwei", vocabulary);
  await page.locator(".bottom-dock nav button", { hasText: "Sets" }).click();
  const tile = page.locator(".deck-tile", { hasText: "Halten eins" });
  const centre = async locator => { const box = await locator.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  // Pressed at once, and still for a moment after a very short tap.
  await page.mouse.move(...await centre(tile)); await page.mouse.down();
  assert.equal(await tile.getAttribute("data-pressed"), "true", "Druck sofort sichtbar");
  // Hold, slide into the menu and let go on an entry, all in one movement.
  await page.locator(".hold-menu[open]").waitFor();
  await page.mouse.move(...await centre(page.getByRole("menuitem", { name: "Karten" })), { steps: 4 });
  assert.equal(await page.locator(".hold-menu [data-over]").innerText(), "Karten");
  await page.mouse.up();
  await page.locator(".flashcard").first().waitFor();
  assert.equal(await page.locator(".hold-menu").count(), 0);
  await page.goBack();
  await tile.waitFor();
  // With a real finger the menu stays open after letting go; arrow keys move through it.
  const touch = await page.context().newCDPSession(page);
  const [touchX, touchY] = await centre(tile);
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: touchX, y: touchY }] });
  await page.locator(".hold-menu[open]").waitFor();
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(400);
  assert.equal(await page.locator(".hold-menu[open]").count(), 1, "Loslassen schliesst das Menü nicht");
  await page.getByRole("menuitem", { name: "Lernen" }).focus();
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Bearbeiten", "Pfeil hoch springt ans Ende");
  await page.keyboard.press("Escape");
  await page.locator(".hold-menu").waitFor({ state: "detached" });
  await tile.focus();
  await tile.click({ button: "right" });
  await page.keyboard.press("Escape");
  await page.locator(".hold-menu").waitFor({ state: "detached" });
  assert.ok(await tile.evaluate(element => element === document.activeElement), "Fokus kehrt zum Set zurück");
  await tile.click();
  await page.getByRole("heading", { name: "Halten eins" }).waitFor();
  // The active tab leads from a set back to all sets, and from there to the top.
  await page.locator(".bottom-dock nav button", { hasText: "Sets" }).click();
  await page.locator(".sets-view").waitFor();
  await page.evaluate(() => { document.querySelector(".sets-view").style.minHeight = "3000px"; window.scrollTo(0, 900); });
  await page.locator(".bottom-dock nav button", { hasText: "Sets" }).click();
  await page.waitForFunction(() => window.scrollY === 0);
  // A window follows the finger: a short pull springs back, a long one closes it.
  await page.locator(".bottom-dock nav button", { hasText: "Home" }).click();
  await page.getByRole("button", { name: "Datum eintragen" }).click();
  const title = page.getByRole("heading", { name: "Prüfungsdatum" });
  await page.waitForTimeout(400);
  const [x, y] = await centre(title);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 40, { steps: 5 }); await page.waitForTimeout(120); await page.mouse.move(x, y + 41); await page.mouse.up();
  await page.waitForTimeout(450);
  assert.ok(await title.isVisible(), "kurz gezogen bleibt offen");
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 190, { steps: 8 }); await page.mouse.up();
  await title.waitFor({ state: "detached" });
});

await scenario("Fokus: Timer läuft in allen Ansichten weiter, geht in die Pause und zählt die Minuten", phone, async page => {
  await save(page, "Fokus", vocabulary);
  await page.evaluate(() => { window.testAwake = 0; Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => { window.testAwake += 1; return { released: false, release: async () => { window.testAwake -= 1; } }; } } }); });
  await page.locator(".bottom-dock nav button", { hasText: "Fokus" }).click();
  await page.getByText("15 min", { exact: true }).click();
  await page.getByRole("button", { name: "Starten" }).click();
  await page.waitForFunction(() => document.querySelector(".focus-clock").textContent.startsWith("14:"));
  await page.waitForFunction(() => window.testAwake === 1);
  await page.locator(".bottom-dock nav button", { hasText: "Home" }).click();
  await page.waitForFunction(() => window.testAwake === 0);
  await page.reload();
  await page.locator(".bottom-dock nav button", { hasText: "15 min" }).waitFor();
  // Moves the end close to now instead of waiting a quarter of an hour.
  await page.evaluate(() => { const state = JSON.parse(localStorage.getItem("kalo-focus")); localStorage.setItem("kalo-focus", JSON.stringify({ ...state, end: Date.now() + 700 })); });
  await page.reload();
  await page.getByText("Zeit für eine Pause").waitFor();
  await page.locator(".bottom-dock nav button", { hasText: "5 min" }).click();
  await page.locator(".focus-state", { hasText: "Pause" }).waitFor();
  await page.getByRole("button", { name: "Pause beenden" }).click();
  await page.getByText("Heute 15 Minuten").waitFor();
});

await scenario("Home: jedes Set einmal, Prüfung in der Hauptkarte, auch schmal ohne Querscrollen", phone, async page => {
  const cards = Array.from({ length: 24 }, (_, i) => ({ front: "Frage " + i, back: "Antwort " + i }));
  await save(page, "Rechnungswesen", cards);
  await save(page, "Englisch", vocabulary);
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  const deck = workspace.decks.find(item => item.title === "Rechnungswesen");
  await post(page, { type: "setDeckMeta", deckId: deck.id, examDate: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) });
  for (const card of deck.cards.slice(0, 21)) await post(page, { type: "sortCard", deckId: deck.id, cardId: card.id, direction: "front", known: true });
  await page.reload(); await page.waitForLoadState("networkidle");
  for (const width of [390, 375, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, width + " px");
  }
  assert.equal(await page.locator(".main").getByText("Rechnungswesen").count(), 1);
  assert.equal(await page.locator(".main").getByText("Englisch").count(), 1);
});

/** Real touch events. The mouse says nothing about them: only a finger can lose its gesture to the scrolling browser. */
async function finger(page) {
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

await scenario("Finger: jede Wischgeste gehört Kalo, auch wenn sie auf dem Wort beginnt", phone, async page => {
  await save(page, "Finger", vocabulary);
  const hand = await finger(page);
  const shows = (selector, pattern, message) => until(page, ([selector, pattern]) => new RegExp(pattern).test(document.querySelector(selector)?.textContent ?? ""), message, [selector, pattern]);
  await openDeck(page, "Finger");
  await page.locator(".preview-card").waitFor(); await page.waitForTimeout(500);
  await hand.swipe(".preview-copy", -180);
  await shows(".preview-count", "^2", "die Vorschau blättert");
  await page.waitForTimeout(500);
  await hand.tap(".preview-copy");
  await page.waitForFunction(() => document.querySelector(".preview-card").dataset.side === "back");
  await page.waitForTimeout(600);
  assert.equal(await page.locator(".preview-card").getAttribute("data-side"), "back", "ein Tipp dreht einmal, nicht zweimal");

  await page.locator(".mode[data-mode=cards]").click();
  await page.locator(".flashcard").waitFor(); await page.waitForTimeout(600);
  await hand.tap(".card-faces .card-copy");
  await page.waitForFunction(() => document.querySelector(".card-faces").dataset.flipped === "true");
  await page.waitForTimeout(600);
  assert.equal(await page.locator(".card-faces").getAttribute("data-flipped"), "true", "auch die Karte dreht nur einmal");
  for (const [i, dx, dy] of [[2, -200, 0], [3, 200, 0], [4, 170, -90]]) {
    await hand.swipe(".card-faces .card-copy", dx, dy);
    await shows(".card-position", "^" + i, "die Karte fliegt weg (" + dx + ", " + dy + ")");
    await page.waitForTimeout(600);
  }
  assert.deepEqual((await page.locator(".sort-count").allInnerTexts()).map(text => text.trim()), ["1", "2"]);
  await page.locator(".examples-button").first().click();
  await page.locator(".examples-dialog[open]").waitFor(); await page.waitForTimeout(500);
  await hand.swipe(".examples-dialog h2", 0, 260);
  await page.locator(".examples-dialog").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Zurück zum Set" }).click();

  await page.locator(".mode[data-mode=learn]").click();
  await page.getByRole("button", { name: "Weiss ich nicht" }).click();
  await page.getByRole("button", { name: "Weiter", exact: true }).waitFor(); await page.waitForTimeout(400);
  const before = await page.locator("#prompt").innerText();
  await hand.swipe("#prompt", -200);
  await until(page, before => document.querySelector("#prompt")?.textContent !== before, "das Ergebnis lässt sich wegwischen", before);
});

await scenario("Finger: ein Tipp dreht auch ohne Klick, ein Tipp auf die rollende Seite dreht nichts", phone, async page => {
  await save(page, "Finger", vocabulary);
  await openDeck(page, "Finger");
  // A busy phone may send no click after a tap; one that only stops the scrolling never gets one.
  const touchWithoutClick = (selector, rolling) => page.evaluate(([selector, rolling]) => {
    const element = document.querySelector(selector), box = element.getBoundingClientRect();
    if (rolling) document.dispatchEvent(new Event("scroll"));
    for (const type of ["pointerdown", "pointerup"]) element.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, isPrimary: true, pointerId: 77, pointerType: "touch", button: 0, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2,
    }));
  }, [selector, rolling]);
  const check = async (selector, isTurned, name) => {
    await page.waitForTimeout(700);
    await touchWithoutClick(selector, true);
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(isTurned), false, name + ": Anhalten dreht nicht");
    await touchWithoutClick(selector, false);
    await page.waitForFunction(isTurned, null, { timeout: 3000 }).catch(() => assert.fail(name + ": der Tipp ohne Klick geht verloren"));
  };
  await page.locator(".preview-card").waitFor();
  await check(".preview-copy", () => document.querySelector(".preview-card").dataset.side === "back", "Vorschau");
  await page.locator(".mode[data-mode=cards]").click();
  await page.locator(".flashcard").waitFor();
  await check(".card-faces .card-copy", () => document.querySelector(".card-faces").dataset.flipped === "true", "Karte");
});

await scenario("Set-Seite: Titel in der Leiste, Karte ändern, hinzufügen, suchen, löschen", phone, async page => {
  await save(page, "Kartenliste", Array.from({ length: 12 }, (_, i) => ({ front: "Frage " + i, back: "Antwort " + i })));
  await openDeck(page, "Kartenliste");
  const title = page.locator(".topbar-title");
  await page.getByRole("heading", { name: "Kartenliste" }).waitFor();
  assert.equal(await title.evaluate(element => getComputedStyle(element).opacity), "0", "oben steht der Titel gross");
  await page.getByRole("heading", { name: "12 Karten" }).evaluate(element => element.scrollIntoView());
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".topbar-title")).opacity === "1");
  const cards = async () => (await page.evaluate(async () => (await fetch("/api/workspace")).json())).workspace.decks[0].cards;
  const before = await cards();
  await page.getByRole("button", { name: "Karte bearbeiten: Frage 1", exact: true }).click();
  await page.getByLabel("Rückseite").fill("Neue Antwort");
  // Something is typed in: neither a tap beside the sheet nor a pull throws it away.
  await page.mouse.click(195, 830);
  await page.waitForTimeout(300);
  assert.equal(await page.getByLabel("Rückseite").inputValue(), "Neue Antwort", "Tipp daneben verwirft nichts");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await page.locator(".row-back", { hasText: "Neue Antwort" }).waitFor();
  await page.getByRole("button", { name: "Karte hinzufügen" }).click();
  for (const n of [1, 2]) {
    await page.getByLabel("Vorderseite").fill("Neu " + n);
    await page.getByLabel("Rückseite").fill("Dazu " + n);
    await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
    await page.getByRole("status").filter({ hasText: n === 1 ? "1 Karte hinzugefügt" : "2 Karten hinzugefügt" }).waitFor();
    assert.equal(await page.getByLabel("Vorderseite").inputValue(), "", "bereit für die nächste Karte");
  }
  await page.locator("dialog[open]").getByRole("button", { name: "Schliessen" }).click();
  await page.getByRole("heading", { name: "14 Karten" }).waitFor();
  const after = await cards();
  assert.deepEqual(after.slice(0, 12).map(card => card.id), before.map(card => card.id), "alle anderen Karten bleiben dieselben");
  assert.deepEqual([after[1].back, after[12].front, after[13].back], ["Neue Antwort", "Neu 1", "Dazu 2"]);
  await page.getByRole("button", { name: "Karten durchsuchen" }).click();
  await page.getByPlaceholder("In diesem Set suchen").fill("dazu");
  assert.equal(await page.locator(".card-rows li").count(), 2);
  await page.getByRole("button", { name: "Karte bearbeiten: Neu 2" }).click();
  await page.getByRole("button", { name: "Karte löschen" }).click();
  await page.getByRole("heading", { name: "13 Karten" }).waitFor();
  assert.equal(await page.locator(".card-rows li").count(), 1);
});

await scenario("Editor: neue Karte mit Cursor, halbe Karte wird benannt, Varianten zugeklappt", phone, async page => {
  await page.getByRole("button", { name: "Neues Set erstellen" }).click();
  await page.getByLabel("Setname").fill("Von Hand");
  const cards = page.locator(".edit-card");
  const cursor = () => page.evaluate(() => { const field = document.activeElement; const card = field.closest(".edit-card"); return [[...document.querySelectorAll(".edit-card")].indexOf(card), card ? [...card.querySelectorAll("textarea")].indexOf(field) : -1]; });
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByText("Schreibe mindestens eine Karte").waitFor();
  assert.deepEqual(await cursor(), [0, 0]);
  await cards.nth(0).locator("textarea").nth(0).fill("Soll");
  await cards.nth(0).locator("textarea").nth(1).fill("links");
  await cards.nth(1).locator("textarea").nth(0).fill("Haben");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByText("Bei Karte 2 fehlt die Rückseite.").waitFor();
  assert.deepEqual(await cursor(), [1, 1], "der Cursor steht dort, wo etwas fehlt");
  await page.keyboard.type("rechts");
  await page.getByRole("button", { name: "Karte", exact: true }).click();
  assert.deepEqual(await cursor(), [2, 0], "die neue Karte ist bereit zum Schreiben");
  await page.getByText("Beispiele und Varianten").first().click();
  await page.getByLabel("Varianten zur Rückseite").first().fill("Links \nlinke Seite");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.locator(".study-modes").waitFor();
  const deck = async () => (await page.evaluate(async () => (await fetch("/api/workspace")).json())).workspace.decks[0];
  assert.deepEqual([(await deck()).cards.length, (await deck()).cards[0].backAliases], [2, ["Links", "linke Seite"]], "die leere Karte fällt weg");
  await page.getByRole("button", { name: "Set bearbeiten" }).click();
  assert.deepEqual(await page.locator(".edit-card details").evaluateAll(all => all.map(item => item.open)), [true, false], "offen nur, wo etwas drinsteht");
});

await scenario("Editor: «Erneut versuchen» nach einem Netzfehler speichert einmal und schliesst ab", phone, async page => {
  const context = page.context();
  await page.getByRole("button", { name: "Neues Set erstellen" }).click();
  await page.getByLabel("Setname").fill("Netzprobe");
  await page.locator(".edit-card textarea").nth(0).fill("Haus");
  await page.locator(".edit-card textarea").nth(1).fill("house");
  await page.getByLabel("Fach").fill("Englisch");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("button", { name: "Erneut versuchen" }).waitFor();
  // What is typed after the failure belongs to the set too.
  await page.locator(".edit-card textarea").nth(1).fill("the house");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await page.getByText("Set gespeichert").waitFor();
  assert.equal(await page.locator("form.editor").count(), 0, "der Editor ist zu");
  const decks = (await page.evaluate(async () => (await fetch("/api/workspace")).json())).workspace.decks;
  assert.deepEqual(decks.map(deck => [deck.title, deck.subject, deck.cards[0].back]), [["Netzprobe", "Englisch", "the house"]]);
});

await scenario("Zurück mit offenen Beispielen: die Seite lässt sich danach wieder scrollen", { width: 390, height: 600 }, async page => {
  await save(page, "Zurück", vocabulary);
  await openDeck(page);
  await page.locator(".study-modes .mode", { hasText: "Karten" }).click();
  await page.locator(".learn .flashcard").waitFor();
  await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).first().click();
  await page.waitForSelector(".examples-dialog[open]");
  await page.goBack();
  await page.waitForSelector(".study-modes");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.equal(await page.evaluate(() => document.body.style.position), "", "die Scrollsperre ist gelöst");
  await page.mouse.wheel(0, 300);
  await until(page, () => scrollY > 0, "die Seite scrollt");
});

await scenario("Computer: Leertaste dreht, 1 und 2 bewerten, Z nimmt zurück", { width: 1280, height: 800 }, async page => {
  await save(page, "Tasten", vocabulary);
  await openDeck(page, "Tasten");
  await page.locator(".mode[data-mode=cards]").click();
  const counts = () => page.locator(".sort-count").allInnerTexts();
  await page.locator(".flashcard").waitFor();
  await page.waitForTimeout(400);
  await page.keyboard.press("Space");
  await page.locator('.card-faces[data-flipped="true"]').first().waitFor();
  await page.keyboard.press("2");
  await page.waitForFunction(() => document.querySelectorAll(".sort-count")[1].textContent.trim() === "1");
  await page.keyboard.press("1");
  await page.waitForFunction(() => document.querySelectorAll(".sort-count")[0].textContent.trim() === "1");
  await page.keyboard.press("z");
  await page.waitForFunction(() => document.querySelectorAll(".sort-count")[0].textContent.trim() === "0");
  assert.equal((await counts())[1].trim(), "1");
});

await scenario("Sofort zurücknehmen: trifft immer die letzte Bewertung, auch wenn sie noch nicht gesichert ist", { width: 1280, height: 800 }, async page => {
  await save(page, "Sofort", vocabulary);
  await openDeck(page, "Sofort");
  await page.locator(".mode[data-mode=cards]").click();
  await page.locator(".flashcard").waitFor();
  await page.waitForTimeout(400);
  const counts = expected => until(page, expected => [...document.querySelectorAll(".sort-count")].map(count => count.textContent.trim()).join() === expected, "Zähler stehen auf " + expected, expected);
  const undone = async () => {
    await counts("0,1");
    assert.match(await page.locator(".card-position").innerText(), /^2 von/, "die zweite Karte ist wieder da");
    await until(page, async () => { const { workspace } = await (await fetch("/api/workspace")).json(); return Object.keys(workspace.reviews).length === 1 && workspace.lastSort?.cardId === workspace.decks[0].cards[0].id; }, "auf dem Server bleibt nur die erste Bewertung");
    assert.equal(await page.getByText("nicht mehr zurücknehmen").count(), 0);
  };
  await page.keyboard.press("2");
  await counts("0,1");
  // The key comes in the very moment the new count appears.
  await page.evaluate(() => new MutationObserver((_, observer) => {
    if (document.querySelector(".sort-count").textContent.trim() !== "1") return;
    observer.disconnect();
    dispatchEvent(new KeyboardEvent("keydown", { key: "z" }));
  }).observe(document.querySelector(".learn"), { subtree: true, childList: true, characterData: true }));
  await page.keyboard.press("1");
  await undone();
  // A slow device: saving takes much longer than the next key press.
  await page.evaluate(() => {
    const request = LockManager.prototype.request;
    LockManager.prototype.request = async function (...args) { await new Promise(resolve => setTimeout(resolve, 400)); return request.apply(this, args); };
  });
  await page.waitForTimeout(400);
  await page.keyboard.press("1");
  await counts("1,1");
  await page.keyboard.press("z");
  await undone();
});

await scenario("Zwei Geräte: eine einzelne Karte ändern, während das Set anderswo geändert wurde", phone, async page => {
  const cards = async () => (await page.evaluate(async () => (await fetch("/api/workspace")).json())).workspace.decks[0].cards;
  /** Another device writes straight to the account, this page does not know yet. */
  const elsewhere = change => page.evaluate(async ([index, back]) => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    const deck = workspace.decks[0];
    const list = back === null ? deck.cards.filter((_, i) => i !== index) : deck.cards.map((card, i) => i === index ? { ...card, back } : card);
    await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { type: "save", deckId: deck.id, title: deck.title, cards: list } }) });
  }, change);
  await save(page, "Gemeinsam", vocabulary);
  await openDeck(page, "Gemeinsam");
  const sheet = page.locator("dialog[open]");
  await page.getByRole("button", { name: "Karte bearbeiten: " + vocabulary[0].front, exact: true }).click();
  await elsewhere([4, "von dort"]);
  await page.getByLabel("Rückseite").fill("von hier");
  await page.getByRole("button", { name: "Speichern" }).click();
  await sheet.waitFor({ state: "detached" });
  assert.deepEqual((await cards()).map(card => card.back).filter(back => back.startsWith("von")), ["von hier", "von dort"], "beide Änderungen bleiben, ohne Rückfrage");
  await page.getByRole("button", { name: "Karte bearbeiten: " + vocabulary[1].front, exact: true }).click();
  await elsewhere([1, "von dort"]);
  await page.getByLabel("Rückseite").fill("von mir");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByText("Diese Karte wurde inzwischen auf einem anderen Gerät geändert.").waitFor();
  assert.equal((await cards())[1].back, "von dort", "dieselbe Karte wird nicht still überschrieben");
  await page.getByRole("button", { name: "Speichern" }).click();
  await sheet.waitFor({ state: "detached" });
  assert.equal((await cards())[1].back, "von mir");
  await page.getByRole("button", { name: "Karte bearbeiten: " + vocabulary[2].front, exact: true }).click();
  await elsewhere([2, null]);
  await page.getByRole("button", { name: "Karte löschen" }).click();
  await sheet.waitFor({ state: "detached" });
  assert.equal((await cards()).length, vocabulary.length - 1, "auf beiden Geräten gelöscht zählt einmal");
});

await scenario("Kalo ist traurig: angefangene Runde verlassen, Fokus aufgeben, und ein Tipp führt zurück", phone, async page => {
  await save(page, "Abbruch", vocabulary);
  await openDeck(page, "Abbruch");
  const pauken = page.locator("button.mode[data-mode=cram]");
  await pauken.click();
  await page.getByRole("button", { name: "Weiss ich nicht" }).waitFor();
  await page.goBack();
  await pauken.waitFor();
  assert.equal(await page.locator(".continue-card .kalo-mascot").count(), 0, "nur hineingeschaut: kein Grund");
  await page.locator(".continue-card").click();
  await page.getByRole("button", { name: "Weiss ich nicht" }).click();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await page.goBack();
  await page.locator('.continue-card [data-scene="sad"]').waitFor();
  assert.match(await page.locator(".continue-card").innerText(), /Noch 4 Karten/);
  assert.equal(await page.evaluate(() => scrollY), 0, "er steht im Bild");
  assert.equal(await page.locator("dialog[open]").count(), 0, "kein Fenster hält auf");
  await page.locator(".continue-card").click();
  await page.waitForFunction(() => document.querySelector(".learn-progress")?.textContent.includes("1 von 5 beantwortet"));
  await page.goBack();
  await page.locator(".bottom-dock nav button", { hasText: "Home" }).click();
  await openDeck(page, "Abbruch");
  await page.locator(".continue-card").waitFor();
  assert.equal(await page.locator(".continue-card .kalo-mascot").count(), 0, "später nicht nochmals");
  await page.locator(".bottom-dock nav button", { hasText: "Fokus" }).click();
  await page.getByRole("button", { name: "Starten" }).click();
  await page.waitForFunction(() => document.querySelector(".focus-clock").textContent.endsWith(":59"));
  // Started by mistake: the first seconds let go at once, and nobody is sad about it.
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "Starten" }).waitFor();
  assert.equal(await page.locator('.focus-kalo [data-scene="sad"]').count(), 0);
  await page.getByRole("button", { name: "Starten" }).click();
  await laterInFocus(page);
  await page.getByRole("button", { name: "Anhalten" }).click();
  await page.locator(".hold-button").waitFor();
  await holdToStop(page);
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.locator('.focus-kalo [data-scene="sad"]').waitFor();
  await page.getByRole("button", { name: "Starten" }).click();
  assert.equal(await page.locator('.focus-kalo [data-scene="sad"]').count(), 0);
  await page.getByRole("button", { name: "Abbrechen" }).click();
});

await scenario("Fest: kein Lernmodus lässt sich verschieben, Weiter liegt überall gleich, beim Antippen springt nichts", phone, async page => {
  await save(page, "Fest", vocabulary);
  const touch = await page.context().newCDPSession(page);
  const swipe = async (fromY, toY) => {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 330, y: fromY }] });
    for (let i = 1; i <= 8; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 330, y: fromY + (toY - fromY) * i / 8 }] });
    // The finger rests before it lifts: after a flick Chromium swallows the next tap wherever panning is off, even on an empty page.
    for (let i = 0; i < 5; i++) { await page.waitForTimeout(30); await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 330 + i % 2, y: toY }] }); }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(250);
  };
  const frame = () => page.evaluate(() => {
    const box = element => { const { left, top, width, height } = element.getBoundingClientRect(); return [left, top, width, height].map(Math.round); };
    const learn = document.querySelector(".learn"), button = document.querySelector(".dock-main button");
    return { learn: box(learn), head: box(document.querySelector(".learn-head")), button: button && box(button), y: scrollY, viewport: visualViewport.offsetTop, tall: document.documentElement.scrollHeight - innerHeight, colour: getComputedStyle(learn).backgroundColor, page: getComputedStyle(document.body).backgroundColor };
  });
  const seen = {};
  const check = async name => {
    const before = await frame();
    assert.deepEqual(before.learn, [0, 0, phone.width, phone.height], name + " füllt den Bildschirm genau");
    assert.equal(before.colour, before.page, name + ": oben deckend, damit iOS nichts verwischt");
    // From the title and from the buttons, both ways: places where nothing scrolls in itself.
    for (const [from, to] of [[60, 420], [780, 300]]) await swipe(from, to);
    await page.mouse.wheel(0, 500); await page.waitForTimeout(100);
    const after = await frame();
    assert.deepEqual([after.learn, after.head, after.y, after.viewport], [before.learn, before.head, 0, 0], name + " bleibt stehen");
    if (before.button) seen[name] = before.button;
  };
  const enter = async mode => { await page.goto(BASE); await page.waitForLoadState("networkidle"); await openDeck(page, "Fest"); await page.locator(`.mode[data-mode=${mode}]`).click(); await page.locator(".learn").waitFor(); await page.waitForTimeout(350); };
  await enter("learn");
  await page.locator(".answers").waitFor();
  await check("Lernen");
  const places = () => page.evaluate(() => [...document.querySelectorAll(".learn-head, .learn-progress, #prompt, .answer, .dock-main button, .dock-more")].map(element => { const { top, height } = element.getBoundingClientRect(); return [Math.round(top), Math.round(height)].join("+"); }).join(" "));
  const before = await places();
  const prompt = await page.locator("#prompt").innerText();
  await page.locator(".answer").filter({ hasNotText: vocabulary.find(card => card.front === prompt).back }).first().tap();
  await page.locator(".answer[data-result=incorrect]").waitFor();
  await page.waitForTimeout(350);
  assert.equal(await places(), before, "nach dem Antippen steht alles am selben Ort");
  await enter("cram"); await page.locator(".answer-field").waitFor(); await check("Pauken");
  const middle = await page.locator(".answer-field textarea").evaluate(element => { const style = getComputedStyle(element); return [parseFloat(style.paddingTop), parseFloat(style.paddingBottom), element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - parseFloat(style.lineHeight)]; });
  assert.ok(Math.abs(middle[0] - middle[1]) <= 1 && Math.abs(middle[2]) <= 1, "«Deine Antwort» steht in der Mitte der Zeile: " + middle);
  await enter("exam"); await check("Probeprüfung Start");
  await page.getByRole("button", { name: "Prüfung starten" }).click(); await page.locator("#prompt").waitFor(); await check("Probeprüfung");
  await enter("match"); await check("Zuordnen Start"); await startMatch(page); await check("Zuordnen");
  await enter("cards"); await page.locator(".flashcard").waitFor();
  assert.equal(await page.locator(".learn-head .icon-button").count(), 3, "oben rechts nur zwei Knöpfe neben Zurück");
  await check("Karten");
  assert.equal(new Set(Object.values(seen).map(String)).size, 1, "der grosse Knopf liegt in jedem Modus gleich: " + JSON.stringify(seen));
}, { touch: true });

await scenario("Kartenmodus: mitten im Durchgang mischen, ohne neu zu beginnen", phone, async page => {
  const cards = Array.from({ length: 14 }, (_, i) => ({ front: "Begriff " + (i + 1), back: "Antwort " + (i + 1) }));
  await save(page, "Mischen", cards);
  await openDeck(page, "Mischen");
  await page.locator(".mode[data-mode=cards]").click();
  await page.locator(".flashcard").waitFor();
  await page.waitForTimeout(400);
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowRight"]) { await page.keyboard.press(key); await page.waitForTimeout(650); }
  const front = () => page.locator(".card-faces .card-copy").first().innerText();
  const card = await front();
  await page.getByRole("button", { name: "Restliche Karten mischen" }).click();
  assert.equal(await page.locator("dialog[open]").count(), 0, "keine Rückfrage, es geht nichts verloren");
  await page.waitForFunction(old => document.querySelector(".card-faces .card-copy")?.textContent !== old, card);
  assert.equal(await page.locator(".card-position").innerText(), "4 von 14", "die Stelle bleibt");
  assert.deepEqual(await page.locator(".sort-count").allInnerTexts(), ["1", "2"], "das Ergebnis bleibt");
  const seen = [];
  for (let i = 3; i < 14; i++) {
    // A slow machine still shows the leaving card: wait for the next one, not for a fixed time.
    await page.waitForFunction(([place, last]) => document.querySelector(".card-position")?.textContent.trim() === place && document.querySelector(".card-faces .card-copy")?.innerText !== last, [i + 1 + " von 14", seen.at(-1) ?? null]);
    await page.waitForTimeout(400);
    seen.push(await front());
    await page.keyboard.press("ArrowRight");
  }
  await page.getByRole("heading", { name: "Set durchgesehen" }).waitFor();
  assert.deepEqual([...seen].sort(), cards.slice(3).map(item => item.front).sort(), "jede restliche Karte kommt genau einmal");
  assert.notDeepEqual(seen, cards.slice(3).map(item => item.front));
});

await scenario("Streak: das Tagesziel zündet die Flamme, auch im Kartenmodus, und hält niemanden auf", phone, async page => {
  await save(page, "Streak", Array.from({ length: 8 }, (_, i) => ({ front: "Wort " + i, back: "word " + i })));
  await post(page, { type: "setGoal", goal: 5 });
  await page.reload(); await page.waitForLoadState("networkidle");
  await openDeck(page, "Streak");
  await page.locator(".mode[data-mode=cards]").click();
  await page.locator(".flashcard").waitFor();
  await page.waitForTimeout(400);
  for (let i = 0; i < 4; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(600); }
  assert.equal(await page.locator(".streak-celebration").count(), 0);
  await page.keyboard.press("ArrowRight");
  await page.locator(".streak-celebration", { hasText: "Tag Streak" }).waitFor();
  assert.ok(await page.locator(".streak-celebration svg").evaluate(element => element.getAnimations({ subtree: true }).some(item => item.playState === "running")), "die Flamme bewegt sich");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.querySelector(".card-position")?.textContent === "7 von 8", undefined, { timeout: 2500 });
  await page.locator(".streak-celebration").waitFor({ state: "detached", timeout: 5000 });
  await page.keyboard.press("ArrowRight"); await page.waitForTimeout(500);
  assert.equal(await page.locator(".streak-celebration").count(), 0, "einmal am Tag");
});

await scenario("Fokus anhalten: zuerst durchatmen, kurz drücken zählt nicht, eine gelöste Karte schon", phone, async page => {
  await save(page, "Hürde", vocabulary);
  await page.locator(".bottom-dock nav button", { hasText: "Fokus" }).click();
  await page.getByRole("button", { name: "Starten" }).click();
  await laterInFocus(page);
  await page.getByRole("button", { name: "Anhalten" }).click();
  await page.getByRole("heading", { name: "Einatmen" }).waitFor();
  assert.ok(await page.locator(".gate-ways").evaluate(element => element.inert), "beim Durchatmen geht noch nichts");
  await page.locator(".gate-ways[data-ready]").waitFor({ timeout: 12_000 });
  const box = await page.locator(".hold-button").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("kalo-focus")).end), "zu kurz gehalten, der Fokus läuft weiter");
  await page.getByRole("button", { name: "Eine Karte lösen" }).click();
  const answer = async good => { const back = vocabulary.find(card => card.front === prompt).back; await page.locator(".answer").filter(good ? { hasText: back } : { hasNotText: back }).first().click(); };
  let prompt = await page.locator(".prompt").innerText();
  await answer(false);
  await page.getByRole("button", { name: "Nächste Karte" }).click();
  await page.waitForFunction(() => !document.querySelector(".answer[data-result]"));
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("kalo-focus")).end), "falsch gelöst, der Fokus läuft weiter");
  prompt = await page.locator(".prompt").innerText();
  await answer(true);
  await page.getByRole("button", { name: "Beenden" }).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("kalo-focus")).end), null, "jetzt steht die Uhr");
});

await scenario("Leiste: nur Symbole, eine Pille, und das Plus wird an Ort zum Minus", phone, async page => {
  await save(page, "Leiste", vocabulary);
  const labels = await page.locator(".bottom-dock nav button").evaluateAll(buttons => buttons.map(button => {
    const text = [...button.querySelectorAll("span")].filter(span => span.textContent.trim()).every(span => { const box = span.getBoundingClientRect(); return box.width <= 2 || getComputedStyle(span).position === "absolute" && box.height <= 2; });
    return [button.textContent.trim().length > 0, text];
  }));
  assert.deepEqual(labels, Array(4).fill([true, true]), "kein sichtbarer Text, der Name bleibt für die Sprachausgabe");
  const look = () => page.locator(".nav-create").evaluate(element => { const { left, top, width } = element.getBoundingClientRect(); return [Math.round(left), Math.round(top), Math.round(width)]; });
  const colour = selector => page.locator(selector).evaluate(element => getComputedStyle(element).backgroundColor);
  assert.equal(await colour(".nav-create"), await colour(".bottom-dock nav"), "das Plus hat die Farbe der Leiste");
  const place = await look();
  await page.getByRole("button", { name: "Neues Set erstellen" }).click();
  await page.locator(".editor-form, form").first().waitFor();
  const minus = page.getByRole("button", { name: "Erstellen schliessen" });
  await minus.waitFor(); await page.waitForTimeout(500);
  const there = await look();
  assert.ok(Math.abs(there[0] - place[0]) <= 1 && Math.abs(there[1] - place[1]) <= 1 && there[2] === place[2], "das Minus steht, wo das Plus war: " + place + " / " + there);
  await minus.click();
  await page.locator(".home-head").waitFor();
  await page.getByRole("button", { name: "Neues Set erstellen" }).waitFor();
});

await scenario("Profil: Abzeichen erzählen, wofür es sie gibt, und der Haken sitzt bei 100 Prozent in der Mitte", phone, async page => {
  await save(page, "Alles sitzt", Array.from({ length: 12 }, (_, i) => ({ front: "Wort " + i, back: "word " + i })));
  await page.evaluate(async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    for (const card of workspace.decks[0].cards) workspace.progress[card.id + ":front"] = { seen: true, streak: 2, missed: false };
    await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { type: "restore", data: workspace } }) });
  });
  await page.reload(); await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.locator("button.badge[data-earned]").first().click();
  const sheet = page.locator("dialog[open]");
  await sheet.getByRole("heading", { name: "10 Karten sitzen" }).waitFor();
  assert.match(await sheet.innerText(), /Erreicht[\s\S]*Dein Bestwert sind \d+\.[\s\S]*Alles sitzt\s+12 von 12/);
  await sheet.getByRole("button", { name: "Schliessen" }).click();
  await sheet.waitFor({ state: "detached" });
  await page.locator("button.badge:not([data-earned])").first().click();
  await sheet.getByText(/^Noch \d+ (Karten?|Tage?)$/).waitFor();
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  await page.setViewportSize({ width: 1280, height: 800 });
  const top = selector => page.locator(selector).evaluate(element => element.getBoundingClientRect().top);
  assert.ok(Math.abs(await top("#calendar") - await top("#badges")) < 1, "am Computer stehen Kalender und Abzeichen nebeneinander");
  await page.getByRole("button", { name: "Statistik" }).click();
  const off = await page.locator(".mastery-list .mastery-ring").first().evaluate(element => {
    const ring = element.getBoundingClientRect(), mark = element.querySelector(".icon-svg").getBoundingClientRect();
    return [ring.left + ring.width / 2 - mark.left - mark.width / 2, ring.top + ring.height / 2 - mark.top - mark.height / 2, mark.width / ring.width];
  });
  assert.ok(Math.abs(off[0]) < 1 && Math.abs(off[1]) < 1 && off[2] < .6, "Haken mittig im Kreis: " + off);
});

await scenario("Speicher: Anzeige öffnet die lange nicht gebrauchten Sets, Löschen geht direkt dort", phone, async page => {
  await save(page, "Aktuell", vocabulary);
  await save(page, "Vom letzten Jahr", vocabulary);
  await page.evaluate(async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    const old = workspace.decks.find(deck => deck.title === "Vom letzten Jahr"), day = 86_400_000;
    workspace.passes = { [old.id + ":front"]: { filter: "all", order: old.cards.map(card => card.id), index: 1, known: [old.cards[0].id], later: [], done: false, updated: Date.now() - 200 * day } };
    await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { type: "restore", data: workspace } }) });
  });
  await page.reload(); await page.waitForLoadState("networkidle");
  assert.equal(await page.locator(".tidy-note").count(), 0, "ohne Grund kein Hinweis");
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await page.getByRole("button", { name: /^Speicher.*belegt, Platz für rund/ }).click();
  const rows = page.locator(".old-sets li");
  assert.deepEqual(await rows.locator("strong").allInnerTexts(), ["Vom letzten Jahr"]);
  assert.match(await rows.first().innerText(), /5 Karten · vor 6 Monaten/);
  await page.getByRole("button", { name: "Vom letzten Jahr löschen" }).click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Löschen", exact: true }).click();
  await page.getByText("Alle Sets waren in den letzten zwei Monaten in Gebrauch.").waitFor();
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  assert.deepEqual(workspace.decks.map(deck => deck.title), ["Aktuell"]);
});

await scenario("Ohne Netz: Neustart zeigt die Sets vom Gerät, eine neue Runde startet und gleicht sich später ab", phone, async page => {
  await save(page, "Tunnel", vocabulary);
  // The copy on the device follows the account after a moment.
  await until(page, async () => JSON.parse(localStorage.getItem("kalo-library") ?? "[]")[1] === (await (await fetch("/api/workspace")).json()).revision, "Kopie auf dem Gerät");
  const blocked = route => route.abort();
  await page.route("**/api/workspace*", blocked);
  await page.reload();
  await page.locator(".learning-primary", { hasText: "Tunnel" }).waitFor();
  await page.locator(".sync-status", { hasText: "Offline" }).waitFor();
  await openDeck(page, "Tunnel");
  await page.locator("button.mode[data-mode=cram]").click();
  await page.getByRole("button", { name: "Weiss ich nicht" }).click();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await page.waitForFunction(() => document.querySelector(".learn-progress")?.textContent.includes("1 von 5 beantwortet"));
  await page.unroute("**/api/workspace*", blocked);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await until(page, async () => (await (await fetch("/api/workspace")).json()).workspace.session?.cursor === 1, "die Antwort kommt beim Konto an");
  await page.locator(".sync-status").waitFor({ state: "detached" });
});

await scenario("Start: die früh geholte Bibliothek wird gebraucht und bleibt nie offen liegen", phone, async page => {
  await save(page, "Früh", vocabulary);
  await until(page, async () => JSON.parse(localStorage.getItem("kalo-library") ?? "[]")[1] === (await (await fetch("/api/workspace")).json()).revision, "Kopie auf dem Gerät");
  // The page closed between saving the copy and noting its revision: the early question then asks for everything.
  // A copy that is gone is the other way round: the early question asked about a revision nobody has any more.
  for (const lost of ["note", "copy"]) {
    await page.evaluate(async lost => { if (lost === "note") localStorage.removeItem("kalo-library"); else await caches.delete("kalo-library"); }, lost);
    const open = new Set();
    const start = request => { if (request.url().includes("/api/workspace")) open.add(request); }, end = request => open.delete(request);
    page.on("request", start); page.on("requestfinished", end); page.on("requestfailed", end);
    await page.reload();
    await page.locator(".learning-primary", { hasText: "Früh" }).waitFor();
    for (let i = 0; i < 40 && open.size; i++) await page.waitForTimeout(100);
    assert.deepEqual([...open].map(request => request.url()), [], "keine Antwort bleibt ungelesen (" + lost + ")");
    page.off("request", start); page.off("requestfinished", end); page.off("requestfailed", end);
    await until(page, () => localStorage.getItem("kalo-library") !== null, "die Kopie ist wieder da");
  }
});

await scenario("Sicherung über 3,2 MB lässt sich nach Bestätigung vollständig wiederherstellen", phone, async page => {
  const decks = Array.from({ length: 2 }, (_, index) => ({
    id: crypto.randomUUID(), title: "Sicherung " + index,
    cards: Array.from({ length: 280 }, (_, i) => ({
      id: crypto.randomUUID(), front: "Frage " + i, back: "Antwort " + i, examples: "x".repeat(5900) + "𠮷",
    })),
  }));
  const workspace = { decks, session: null, reviews: {}, progress: {}, mistakes: {}, records: { cards: 50, streak: 7, dates: { cards50: "2026-09-02" } } };
  const buffer = Buffer.from(JSON.stringify({ format: "kalo", version: 1, workspace }));
  assert.ok(buffer.length > 3_200_000);
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await page.locator('.file-button input[type="file"]').setInputFiles({ name: "Kalo Sicherung.json", mimeType: "application/json", buffer });
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/2 Sets und 560 Karten/).waitFor();
  assert.equal(await page.evaluate(async () => (await (await fetch("/api/workspace")).json()).workspace.decks.length), 0);
  const reply = page.waitForResponse(r => r.url().endsWith("/api/workspace") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Ersetzen" }).click();
  assert.equal((await reply).status(), 200);
  const restored = await page.evaluate(async () => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    return [workspace.decks.length, workspace.decks[1].cards.length, workspace.decks[1].cards.at(-1).examples.slice(-2), workspace.records.dates.cards50];
  });
  assert.deepEqual(restored, [2, 280, "𠮷", "2026-09-02"]);
});

for (const [state, text] of results) console.log((state === "ok" ? "ok   " : "FAIL ") + text);
const failed = results.filter(([state]) => state !== "ok").length;
console.log(results.length - failed + " von " + results.length + " Browserprüfungen bestanden");
process.exit(failed ? 1 : 0);
