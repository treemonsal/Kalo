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

const vocabulary = [
  { front: "die Rechnung", back: "invoice", examples: "Wir haben die Rechnung bezahlt.\nWe have already paid the invoice." },
  { front: "die Frist", back: "deadline", examples: "The deadline is on Friday." },
  { front: "das Angebot", back: "offer" }, { front: "der Vertrag", back: "contract" }, { front: "die Mahnung", back: "reminder" },
];

async function scenario(name, viewport, run, { colorScheme, cookies } = {}) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport, colorScheme });
  if (cookies) await page.context().addCookies(cookies.map(cookie => ({ ...cookie, url: BASE })));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await signIn(page);
    await run(page);
    assert.deepEqual(errors, [], "keine JavaScript-Fehler");
    results.push(["ok", name]);
  } catch (error) {
    results.push(["FAIL", name + ": " + (error instanceof Error ? error.message : String(error)).split("\n")[0]]);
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
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.locator(".milestone").evaluate(element => {
      const box = element.getBoundingClientRect();
      const body = element.querySelector(".milestone-body").getBoundingClientRect();
      const dock = element.querySelector(".stage-dock").getBoundingClientRect();
      const button = element.querySelector(".dock-main button").getBoundingClientRect();
      return { page: document.documentElement.scrollWidth, width: innerWidth, left: box.left, right: box.right, height: box.height,
        gap: dock.top - body.bottom, buttonRight: button.right };
    });
    assert.ok(layout.page <= layout.width + 1 && layout.left >= 0 && layout.right <= width + 1 && layout.buttonRight <= width + 1, JSON.stringify(layout));
    assert.ok(layout.gap <= 24 && layout.height < 724, "Abschluss bleibt kompakt: " + JSON.stringify(layout));
  }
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
  const journal = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith("kalo-outbox-v2:")))));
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
  await page.waitForFunction(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith("kalo-outbox-v2:")))).items.length === 2);
  await page.reload(); await page.waitForLoadState("networkidle");
  await page.locator(".continue-card").first().click();
  await page.locator(".answer-field textarea").waitFor();
  assert.notEqual(await page.locator("#prompt").innerText(), prompt, "die offline gespeicherte Antwort bleibt nach Neustart übernommen");
  await page.unroute("**/api/workspace", offline);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForFunction(async nextId => {
    const { workspace } = await (await fetch("/api/workspace")).json();
    return workspace.session.id === nextId && workspace.session.cursor === 1;
  }, nextId);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith("kalo-outbox-v2:")))).items.length === 0);
});

await scenario("Erster Start: drei Wege und Beispielset", phone, async page => {
  for (const way of ["Aus Unterlagen mit ChatGPT", "Liste importieren", "Selbst schreiben"]) assert.equal(await page.getByText(way).count(), 1, way);
  await page.getByRole("button", { name: "Beispielset ausprobieren" }).click();
  await page.waitForSelector("text=Beispiel: Rechnungswesen Grundlagen");
});

await scenario("Kartenmodus: Wischen in beide Richtungen und Pfeile", { width: 1280, height: 860 }, async page => {
  await save(page, "Wischtest", vocabulary);
  await page.locator(".deck-tile", { hasText: "Wischtest" }).click();
  await page.locator("button.mode", { hasText: "Karten" }).click();
  await page.waitForSelector(".flashcard");
  const counter = () => page.locator(".card-viewer .study-progress span").innerText();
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

await scenario("Beispiele: Lösung ausgeblendet, Lückentext, nach dem Umdrehen voll", phone, async page => {
  await save(page, "Beispiele", vocabulary);
  await page.locator(".deck-tile", { hasText: "Beispiele" }).click();
  await page.locator("button.mode", { hasText: "Karten" }).click();
  await page.waitForSelector(".flashcard");
  await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).first().click();
  await page.waitForSelector(".examples-copy");
  const before = await page.locator(".example-lines").innerText();
  assert.ok(before.includes("paid the ___") && !/invoice/i.test(before), "vor dem Antworten ausgeblendet");
  await page.getByRole("button", { name: /Lückentext-Karte/ }).first().click();
  await page.waitForSelector("text=Als Karte gespeichert");
  await page.getByRole("button", { name: "Beispiele schliessen" }).click();
  await page.waitForTimeout(300);
  await page.locator(".card-flip").first().click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Beispiele und Erklärung anzeigen" }).first().click();
  await page.waitForSelector(".example-lines");
  assert.ok((await page.locator(".example-lines").innerText()).includes("paid the invoice"), "nach dem Umdrehen voller Satz");
});

await scenario("Lernen: Wörter, Wischen folgt dem Finger, Beispiel nach falscher Antwort", phone, async page => {
  await save(page, "Lernen", vocabulary);
  await page.locator(".deck-tile", { hasText: "Lernen" }).click();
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
  assert.equal(await page.locator(".answer-mark").count(), 0, "Wischen geht weiter");
});

await scenario("Navigation: Zurück führt in den Tab, Menü im Set", phone, async page => {
  await save(page, "Navigation", vocabulary);
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await page.locator(".deck-tile").first().click();
  await page.getByRole("button", { name: "Zurück zu Profil" }).click();
  await page.waitForSelector(".profile-head");
  await page.locator(".deck-tile").first().click();
  await page.locator(".more-menu summary").click();
  assert.equal(await page.locator(".more-list button").count(), 3);
  // A tap on plain content next to the menu, not on a control below it.
  const heading = await page.locator(".page-head h1").boundingBox();
  await page.mouse.click(heading.x + 4, heading.y + 4);
  assert.equal(await page.locator(".more-menu").evaluate(element => element.open), false, "schliesst bei Tipp daneben");
});

await scenario("320 px: kein Querscrollen, Modi als Zeilen", { width: 320, height: 640 }, async page => {
  await save(page, "Rechnungswesen Grundlagen für die Abschlussprüfung", vocabulary);
  await page.locator(".deck-tile").first().click();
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
  await page.reload(); await page.waitForLoadState("networkidle");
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
  await page.locator(".deck-tile", { hasText: "Demo" }).click();
  await page.locator("button.mode", { hasText: "Karten" }).click();
  await page.waitForSelector('.card-stage[data-demo="true"]');
  await page.locator(".card-flip").first().click({ force: true });
  assert.equal(await page.locator(".card-stage").evaluate(element => element.dataset.demo), undefined, "die nächste Kartenfrage bleibt nach Unterbrechen nicht ausgeblendet");
});

await scenario("Feinschliff: Kreis mittig, kein Leuchten, Dialog dunkelt Leiste ab, kein blauer Ring nach Tippen", phone, async page => {
  await save(page, "Schliff", vocabulary);
  await page.locator(".deck-tile", { hasText: "Schliff" }).click();
  await page.locator("button.mode", { hasText: "Karten" }).click();
  await page.waitForSelector(".flashcard");
  assert.equal(await page.getByText("Wischen: links noch nicht").count(), 0, "kein Erklärsatz mehr");
  assert.equal(await page.locator(".progress-line > i").evaluate(element => getComputedStyle(element).boxShadow), "none", "kein Leuchten");
  const theme = () => page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content"));
  const before = await theme();
  // One rated card, so «Mischen» asks before starting over.
  await page.locator(".card-dock .rate-again").click();
  await page.waitForTimeout(800);
  const shuffle = page.getByRole("button", { name: "Karten mischen und neu beginnen" });
  await shuffle.click();
  await page.waitForSelector(".sheet-dialog[open]");
  assert.notEqual(await theme(), before, "Statusleiste dunkelt mit ab");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  assert.notEqual(outline, "solid", "kein blauer Ring nach Tippen");
  await page.locator(".sheet-dialog").getByRole("button", { name: "Abbrechen" }).click();
  await page.waitForTimeout(300);
  assert.equal(await theme(), before, "Farbe kommt zurück");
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
});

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
  const width = () => page.locator(".study-progress .progress-line > i").evaluate(element => parseFloat(element.style.width));
  await page.reload(); await page.waitForLoadState("networkidle");
  await page.locator(".deck-tile", { hasText: "Leiste" }).click();
  await page.locator("button.mode", { hasText: "Lernen" }).click();
  await page.waitForSelector("#prompt");
  assert.equal(await width(), 0, "gespeicherte Stufen füllen die neue Leiste nicht");
  const fill = await page.locator(".study-progress .progress-line > i").evaluate(element => getComputedStyle(element).backgroundColor);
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
  await page.waitForFunction(old => parseFloat(document.querySelector(".study-progress .progress-line > i").style.width) > old, resumedWidth);
});

await scenario("Vorschau: schnelle Tipps am Rand und Umdrehen unterbrechen keine zukünftigen Wechsel", phone, async page => {
  await save(page, "Schnelle Vorschau", vocabulary.slice(0, 2));
  await page.locator(".deck-tile").first().click();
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

await scenario("Vorlesen: lokale Stimme, Sprachwahl pro Seite und kein Remote-Fallback", phone, async page => {
  await save(page, "Vorlesen", [{ front: "die Rechnung", back: "invoice" }]);
  await page.evaluate(() => {
    window.reviewUtterances = [];
    window.reviewVoices = [{ lang: "de-CH", localService: true }, { lang: "en-GB", localService: false }, { lang: "en-US", localService: true }];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: class { constructor(text) { this.text = text; } } });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      cancel() {}, getVoices: () => window.reviewVoices, speak: utterance => window.reviewUtterances.push(utterance),
    } });
  });
  await page.locator(".deck-tile", { hasText: "Vorlesen" }).click();
  const preview = page.locator(".preview-card");
  await preview.click();
  await page.waitForFunction(() => document.querySelector(".preview-card")?.dataset.side === "back");
  await page.getByRole("button", { name: "Vorlesen", exact: true }).click();
  assert.equal(await page.evaluate(() => window.reviewUtterances.at(-1).voice.localService), true);
  assert.equal(await page.evaluate(() => window.reviewUtterances.at(-1).lang), "en-US");
  await page.getByRole("combobox", { name: "Vorlesesprache" }).selectOption("fr-CH");
  await page.getByRole("button", { name: "Vorlesen", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Keine Stimme" }).waitFor();
  assert.equal(await page.evaluate(() => window.reviewUtterances.length), 1, "kein Default- oder Remote-Fallback");
  await preview.click();
  await page.waitForFunction(() => document.querySelector(".preview-card")?.dataset.side === "front");
  assert.equal(await page.getByRole("combobox", { name: "Vorlesesprache" }).inputValue(), "auto");
  await preview.click();
  await page.waitForFunction(() => document.querySelector(".preview-card")?.dataset.side === "back");
  assert.equal(await page.getByRole("combobox", { name: "Vorlesesprache" }).inputValue(), "fr-CH");
  await page.getByRole("button", { name: "Kartenmodus im Vollbild" }).click();
  await page.locator(".card-flip").click();
  await page.waitForFunction(() => document.querySelector(".card-face")?.classList.contains("back"));
  assert.equal(await page.getByRole("combobox", { name: "Vorlesesprache" }).inputValue(), "fr-CH");
  await page.evaluate(() => localStorage.removeItem("kalo-speech:back"));
});

await scenario("Zuordnen: blockierendes erstes Paar wird ersetzt; unmögliche Auswahl erklärt sich", phone, async page => {
  await save(page, "Paare", [{ front: "A", back: "B" }, { front: "A", back: "C" }, { front: "B", back: "D" }]);
  await page.locator(".deck-tile").first().click();
  await page.evaluate(() => { Math.random = () => 0.999999; });
  await page.locator(".mode", { hasText: "Zuordnen" }).click();
  await page.getByRole("button", { name: "Spiel starten" }).click();
  assert.equal(await page.locator(".match-tile").count(), 4);
  await page.getByRole("button", { name: "Zurück zum Set" }).click();
  await save(page, "Keine Paare", [{ front: "Gleich", back: "gleich" }, { front: "Identisch", back: "identisch" }]);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await page.locator(".deck-tile", { hasText: "Keine Paare" }).click();
  await page.locator(".mode", { hasText: "Zuordnen" }).click();
  await page.getByRole("heading", { name: "Keine eindeutigen Paare" }).waitFor();
  await page.getByRole("button", { name: "Zum Set", exact: true }).click();
  await page.waitForSelector(".deck-preview");
});

await scenario("Quizlet-Runde: Vorschaukarte, Gruppen, richtige Antwort geht von selbst weiter", phone, async page => {
  await save(page, "Vorschau", vocabulary);
  await page.locator(".deck-tile").first().click();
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
  await page.locator(".deck-tile").first().click();
  await page.locator(".mode", { hasText: "Zuordnen" }).click();
  await page.getByRole("button", { name: "Spiel starten" }).click();
  assert.equal(await page.locator(".match-tile").count(), 10);
  const pairs = Object.fromEntries(vocabulary.flatMap(card => [[card.front, card.back], [card.back, card.front]]));
  const texts = await page.locator(".match-tile").allInnerTexts();
  await page.locator(".match-tile", { hasText: texts[0] }).click();
  await page.locator(".match-tile").filter({ hasText: texts.find(text => text !== texts[0] && pairs[texts[0]] !== text) }).first().click();
  await page.waitForSelector(".match-time[data-penalty]");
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
  await page.waitForSelector(".mode >> text=Bestzeit");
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
      assert.ok(state.icons.length && state.icons.every(href => href.startsWith("/kalo-brown-")), where + ": Graphit-Symbole");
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
    assert.equal(await page.getByRole("heading", { name: "Tagesziel" }).count(), 1, "übrige Einstellungen bleiben");
    graphite(await look(), "Einstellungen");
    if (process.env.KALO_SHOTS) { await page.waitForTimeout(800); await page.screenshot({ path: process.env.KALO_SHOTS + "/settings-" + label + ".png" }); }
  }, { colorScheme: "light", cookies: [{ name: "kalo-appearance", value: appearance }, { name: "kalo-design", value: "classic" }] });
}

for (const [state, text] of results) console.log((state === "ok" ? "ok   " : "FAIL ") + text);
const failed = results.filter(([state]) => state !== "ok").length;
console.log(results.length - failed + " von " + results.length + " Browserprüfungen bestanden");
process.exit(failed ? 1 : 0);
