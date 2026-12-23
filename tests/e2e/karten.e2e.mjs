// Card mode, examples, preview and reading aloud.
import assert from "node:assert/strict";
import { save, openDeck, post, until, vocabulary, scenario, phone, openStudy, finishedUnit, finger } from "./helpers.mjs";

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

await scenario("Wisch-Demo: Berührung beendet die Demo vollständig", phone, async page => {
  await save(page, "Demo", vocabulary);
  await page.evaluate(() => localStorage.removeItem("kalo-swipe-demo"));
  await openDeck(page, "Demo");
  await page.locator("button.mode[data-mode=cards]").click();
  await page.waitForSelector('.card-stage[data-demo="true"]');
  await page.locator("button.card-flip").first().click({ force: true });
  assert.equal(await page.locator(".card-stage").evaluate(element => element.dataset.demo), undefined, "die nächste Kartenfrage bleibt nach Unterbrechen nicht ausgeblendet");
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
