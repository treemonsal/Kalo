// Navigation, look, focus and profile.
import assert from "node:assert/strict";
import { BASE, save, openDeck, post, laterInFocus, edge, vocabulary, scenario, phone } from "./helpers.mjs";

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
      assert.equal(state.page, "rgb(20, 20, 20)", where + ": Graphit-Hintergrund");
      assert.equal(state.ink, "rgb(255, 255, 255)", where + ": heller Text");
      assert.equal(state.bar, "#141414", where + ": Statusleiste Graphit");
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
