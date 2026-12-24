// Learning rounds, matching, the practice exam and the way typed answers are checked.
import assert from "node:assert/strict";
import { BASE, save, openDeck, post, until, startMatch, laterInFocus, holdToStop, vocabulary, scenario, phone, finishedUnit } from "./helpers.mjs";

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

await scenario("Zuordnen mit langen Definitionen: vier grosse Paare, lesbare Schrift, kein Wort läuft aus der Kachel", phone, async page => {
  const definitions = { "Mängelrüge": "Mitteilung an den Verkäufer, dass die Ware Mängel hat. Sie muss sofort nach der Prüfung der Ware erfolgen.", "Gewährleistungsansprüche": "Rechte des Käufers bei Mängeln: Wandelung, Minderung oder Ersatz der mangelhaften Ware durch einwandfreie.",
    "Nachfrist": "Angemessene Frist, die der Käufer dem Verkäufer setzt, damit dieser die verspätete Lieferung noch erbringen kann.", "Lieferverzug": "Die Lieferung trifft nicht zum vereinbarten Termin ein, und der Käufer hat den Verkäufer deswegen gemahnt.",
    "Annahmeverzug": "Der Käufer nimmt die richtig gelieferte Ware ohne Grund nicht an und trägt darum die Kosten für das Lagern." };
  await save(page, "Kaufvertrag", Object.entries(definitions).map(([front, back]) => ({ front, back })));
  await openDeck(page);
  await page.locator(".mode", { hasText: "Zuordnen" }).click();
  await startMatch(page);
  const tiles = await page.locator(".match-tile").evaluateAll(all => all.map(tile => { const text = tile.firstElementChild;
    return { text: text.textContent, size: parseFloat(getComputedStyle(text).fontSize), fits: text.scrollHeight <= text.clientHeight + 1 && text.scrollWidth <= text.clientWidth + 1 && text.offsetHeight <= tile.clientHeight }; }));
  assert.equal(tiles.length, 8);
  for (const tile of tiles) { assert.ok(tile.fits, "passt nicht: " + tile.text); assert.ok(tile.size >= (tile.text.length > 40 ? 14 : 16), tile.size + " px für " + tile.text); }
});

await scenario("Plapperprobe: frei erzählen, nur Fehlendes sehen, «Hatte ich», genau diese Karten üben", phone, async page => {
  await save(page, "Plappern", [{ front: "Aktiven", back: "Vermögen eines Unternehmens" }, { front: "Passiven", back: "Fremdkapital und Eigenkapital" },
    { front: "Liquidität", back: "Zahlungsfähigkeit" }, { front: "Abschreibung", back: "Wertverminderung" }]);
  await openDeck(page, "Plappern");
  const tile = page.locator(".mode[data-mode=talk]");
  assert.match(await tile.innerText(), /frei reden/);
  await tile.click();
  await page.getByRole("button", { name: "Loslegen" }).click();
  const field = page.locator(".talk-field textarea"), clock = page.locator(".learn-time");
  assert.ok(await field.evaluate(element => element === document.activeElement), "das Feld ist im selben Tipp aktiv, sonst öffnet das iPhone keine Tastatur");
  await page.waitForTimeout(1300);
  assert.equal(await clock.innerText(), "2:00", "die Zeit wartet auf das erste Wort");
  assert.ok(await page.getByRole("button", { name: "Fertig" }).isDisabled());
  await field.fill("Aktiven sind das Vermögen vom Unternehmen, und Liquidität");
  await page.getByText("1 von 4", { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector(".learn-time").textContent < "2:00");

  // A call comes in, the app is closed: the words and the time are still there.
  await page.reload(); await page.waitForLoadState("networkidle");
  await openDeck(page, "Plappern"); await tile.click();
  await page.getByRole("heading", { name: "Du warst mitten im Reden" }).waitFor();
  await page.getByRole("button", { name: "Weiterreden" }).click();
  assert.match(await field.inputValue(), /und Liquidität$/);
  await page.getByText("Die Zeit läuft ab dem ersten Wort.").waitFor();
  await field.press("End"); await field.pressSequentially(" ist auch wichtig.");
  await page.getByRole("button", { name: "Fertig" }).click();

  const list = title => page.locator(".talk-review section", { has: page.getByRole("heading", { name: title }) }).locator("li strong").allInnerTexts();
  assert.deepEqual(await list("Hat gefehlt"), ["Passiven", "Abschreibung"]);
  assert.deepEqual(await list("Nur halb"), ["Liquidität"]);
  assert.ok(!(await page.locator(".talk-list").allInnerTexts()).join().includes("Vermögen"), "was da war, steht nicht mehr da");
  assert.equal(await page.locator(".talk-score").innerText().then(text => text.replace(/\s+/g, " ")), "1 von 4 kam vor");
  const own = page.getByRole("button", { name: "Hatte ich: Passiven" });
  // Places in the layout: the button itself springs for a moment under the finger, as every button does.
  const places = () => page.locator(".talk-list li > *, .talk-review h2").evaluateAll(all => all.map(item => [item.offsetLeft, item.offsetTop, item.offsetWidth, item.offsetHeight]));
  const before = await places();
  await own.click();
  assert.equal(await own.getAttribute("aria-pressed"), "true");
  assert.deepEqual(await places(), before, "beim Antippen verschiebt sich nichts");
  assert.equal(await page.locator(".talk-score strong").innerText(), "2");

  // The schedule stays as it was, and the round holds the two missing cards only.
  const state = () => page.evaluate(async () => (await (await fetch("/api/workspace")).json()).workspace);
  const untouched = await state();
  assert.deepEqual([untouched.reviews, untouched.progress, untouched.mistakes], [{}, {}, {}], "nicht erwähnt heisst nicht vergessen");
  await page.getByRole("button", { name: "2 Karten üben" }).click();
  await page.locator("#prompt").waitFor();
  await page.getByText("0 von 2 beantwortet").waitFor();
  await until(page, async () => (await (await fetch("/api/workspace")).json()).workspace.session?.mode === "cram", "die Runde kommt auf dem Server an");
  const { session, decks } = await state();
  assert.deepEqual(session.initial.map(id => decks[0].cards.find(card => card.id === id).front).sort(), ["Abschreibung", "Liquidität"]);
  await page.getByRole("button", { name: "Lernen unterbrechen" }).click();
  await page.locator(".mode[data-mode=talk]", { hasText: "2 von 4" }).waitFor();

  await page.locator(".mode[data-mode=talk]").click();
  await page.getByRole("button", { name: "Loslegen" }).click();
  await field.fill("Aktiven sind Vermögen. Passiven sind Fremdkapital und Eigenkapital. Liquidität ist Zahlungsfähigkeit. Abschreibung ist eine Wertverminderung.");
  await page.getByRole("button", { name: "Fertig" }).click();
  await page.getByRole("heading", { name: "Nichts vergessen" }).waitFor();
});

await scenario("Plapperprobe: Abkürzungen zählen, verdrehte Aussagen stehen mit dem eigenen Satz da", phone, async page => {
  await save(page, "Verdreht", [{ front: "SNB", back: "Schweizerische Nationalbank, sorgt für Preisstabilität" }, { front: "Aktiven", back: "Vermögen eines Unternehmens" },
    { front: "Passiven", back: "Fremdkapital und Eigenkapital" }]);
  await openDeck(page, "Verdreht");
  await page.locator(".mode[data-mode=talk]").click();
  await page.getByRole("button", { name: "Loslegen" }).click();
  await page.locator(".talk-field textarea").fill("Die Nationalbank sorgt für Preisstabilität. Aktiven sind Fremdkapital und Eigenkapital. Passiven sind das Vermögen eines Unternehmens.");
  await page.getByRole("button", { name: "Fertig" }).click();
  const twisted = page.getByRole("region", { name: "Klingt verdreht" });
  assert.deepEqual(await twisted.locator("li strong").allInnerTexts(), ["Aktiven", "Passiven"]);
  await twisted.getByText("Du sagtest: «Aktiven sind Fremdkapital und Eigenkapital»").waitFor();
  assert.equal(await page.locator(".talk-score strong").innerText(), "1", "die Nationalbank ist die SNB");
  // Kalo only hears words. The last word belongs to the person.
  await page.getByRole("button", { name: "Hatte ich: Aktiven" }).click();
  assert.equal(await page.locator(".talk-score strong").innerText(), "2");
  await page.getByRole("button", { name: "1 Karte üben" }).waitFor();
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
  await enter("talk"); await check("Plapperprobe Start");
  await page.getByRole("button", { name: "Loslegen" }).click(); await page.locator(".talk-field").waitFor(); await check("Plapperprobe");
  await enter("match"); await check("Zuordnen Start"); await startMatch(page); await check("Zuordnen");
  await enter("cards"); await page.locator(".flashcard").waitFor();
  assert.equal(await page.locator(".learn-head .icon-button").count(), 3, "oben rechts nur zwei Knöpfe neben Zurück");
  await check("Karten");
  assert.equal(new Set(Object.values(seen).map(String)).size, 1, "der grosse Knopf liegt in jedem Modus gleich: " + JSON.stringify(seen));
}, { touch: true });

await scenario("Duell: ein Ergebnis ohne Verbindung wird gemeldet und lässt sich nachreichen", phone, async page => {
  await save(page, "Duell", vocabulary);
  const { workspace } = await page.evaluate(async () => (await fetch("/api/workspace")).json());
  const { token } = await post(page, { type: "createDuel", deckId: workspace.decks[0].id });
  let offline = true;
  await page.route("**/api/workspace", route => offline && route.request().postDataJSON()?.action?.type === "duelResult" ? route.abort("failed") : route.continue());
  await page.goto(page.url().split("?")[0] + "?duel=" + token);
  await page.getByRole("button", { name: "Los geht’s" }).click();
  const questions = Number(/von (\d+)/.exec(await page.locator(".learn-progress").innerText())[1]);
  for (let i = 1; i <= questions; i++) {
    await page.getByText(i + " von " + questions, { exact: true }).waitFor();
    await page.locator(".answers button:not([disabled])").first().click();
  }
  await page.getByRole("alert").filter({ hasText: "noch nicht gespeichert" }).waitFor();
  assert.equal(await page.locator(".duel-results li").count(), 0);
  offline = false;
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await page.locator(".duel-results li[data-own]").waitFor();
  assert.equal(await page.getByRole("alert").filter({ hasText: "noch nicht gespeichert" }).count(), 0);
  assert.equal(await page.locator(".duel-results li").count(), 1);
});
