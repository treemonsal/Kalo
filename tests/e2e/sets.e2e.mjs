// Home, sets, editor, storage and working without a connection.
import assert from "node:assert/strict";
import { BASE, save, openDeck, post, until, vocabulary, scenario, phone } from "./helpers.mjs";

await scenario("Erster Start: drei Wege und Beispielset", phone, async page => {
  for (const way of ["Aus Unterlagen mit ChatGPT", "Liste importieren", "Selbst schreiben"]) assert.equal(await page.getByText(way).count(), 1, way);
  await page.getByRole("button", { name: "Beispielset ausprobieren" }).click();
  await page.waitForSelector("text=Beispiel: Rechnungswesen Grundlagen");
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

await scenario("Editor: die Antwort geht verloren, das Set gibt es trotzdem nur einmal", phone, async page => {
  // The server saves, but the device never hears of it.
  let lost = 0;
  await page.route("**/api/workspace", async route => {
    if (route.request().postDataJSON()?.action?.type !== "save" || lost) return route.continue();
    lost += 1; await route.fetch(); await route.abort("failed");
  });
  const decks = async () => (await page.evaluate(async () => (await fetch("/api/workspace")).json())).workspace.decks;
  await page.getByRole("button", { name: "Neues Set erstellen" }).click();
  await page.getByLabel("Setname").fill("Einmal");
  await page.locator(".edit-card textarea").nth(0).fill("Haus");
  await page.locator(".edit-card textarea").nth(1).fill("house");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await page.getByText("Set gespeichert").waitFor();
  assert.deepEqual((await decks()).map(deck => [deck.title, deck.cards.length]), [["Einmal", 1]]);
  // The same for a change: no word about another device, because there is none.
  await page.getByRole("button", { name: "Set bearbeiten" }).click();
  await page.getByLabel("Setname").fill("Einmal umbenannt");
  lost = 0;
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await page.getByRole("heading", { name: "Einmal umbenannt" }).waitFor();
  assert.equal((await decks()).length, 1);
});

await scenario("Editor: Datum und Fach vom anderen Gerät bleiben, solange sie hier niemand ändert", phone, async page => {
  await save(page, "Zwei Orte", vocabulary);
  const deck = async () => (await page.evaluate(async () => (await fetch("/api/workspace")).json())).workspace.decks[0];
  await openDeck(page);
  await page.getByRole("button", { name: "Set bearbeiten" }).click();
  await page.getByLabel("Setname").fill("Zwei Orte neu");
  await post(page, { type: "setDeckMeta", deckId: (await deck()).id, examDate: "2099-06-01", subject: "Englisch" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByText("Set gespeichert").waitFor();
  assert.deepEqual([(await deck()).title, (await deck()).examDate, (await deck()).subject], ["Zwei Orte neu", "2099-06-01", "Englisch"]);
  await page.getByRole("button", { name: "Set bearbeiten" }).click();
  assert.equal(await page.getByLabel("Fach").inputValue(), "Englisch");
  await page.getByLabel("Fach").fill("");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.locator("form.editor").waitFor({ state: "detached" });
  assert.deepEqual([(await deck()).examDate, (await deck()).subject], ["2099-06-01", null]);
});

await scenario("Editor: Angefangenes geht nie ohne Frage verloren, auch nicht beim Importieren", phone, async page => {
  await save(page, "Schon da", vocabulary);
  await page.getByRole("button", { name: "Neues Set erstellen" }).click();
  await page.getByLabel("Setname").fill("Angefangen");
  await page.getByRole("button", { name: "Erstellen schliessen" }).click();
  const begun = page.getByRole("button", { name: "Angefangen weiterbearbeiten" });
  await begun.waitFor();
  await page.getByRole("button", { name: "Neues Set erstellen" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Liste importieren" }).click();
  await page.locator("main textarea").fill("Hund;dog\nKatze;cat");
  await page.getByRole("button", { name: "Vorschau" }).click();
  await page.getByRole("button", { name: "Karten in den Editor übernehmen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "Erstellen schliessen" }).click();
  await page.getByRole("button", { name: "Lokalen Entwurf verwerfen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Abbrechen" }).click();
  await begun.waitFor();
  await page.getByRole("button", { name: "Lokalen Entwurf verwerfen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Verwerfen" }).click();
  await begun.waitFor({ state: "detached" });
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
