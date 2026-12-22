// Kalo Quiz: eine Frage, sofort die Auflösung, Treffer in Folge.
// Eigene Fragen: in TOPICS ergänzen, [Frage, Antwort], Antworten höchstens 16 Zeichen und im Thema einmalig.
const TOPICS = {
  Englisch: [["invoice", "die Rechnung"], ["supplier", "der Lieferant"], ["deadline", "die Frist"], ["revenue", "der Umsatz"], ["to postpone", "verschieben"], ["quote", "die Offerte"], ["in advance", "im Voraus"],
    ["profit", "der Gewinn"], ["warehouse", "das Lager"], ["on behalf of", "im Namen von"], ["receipt", "die Quittung"], ["to cancel", "stornieren"], ["employer", "der Arbeitgeber"], ["salary", "der Lohn"],
    ["to attach", "anhängen"], ["discount", "der Rabatt"], ["branch", "die Filiale"], ["competitor", "der Konkurrent"], ["expenses", "die Ausgaben"], ["to increase", "zunehmen"]],
  Wirtschaft: [["Abzug bei rascher Zahlung", "Skonto"], ["Das Preisniveau steigt", "Inflation"], ["Kunde, der uns Geld schuldet", "Debitor"], ["Nur ein Anbieter am Markt", "Monopol"], ["Gewinnanteil für Aktionäre", "Dividende"],
    ["Berufliche Vorsorge", "2. Säule"], ["Wertverlust einer Anlage", "Abschreibung"], ["Absprache unter Konkurrenten", "Kartell"], ["Lohn nach allen Abzügen", "Nettolohn"], ["Die Wirtschaft schrumpft", "Rezession"],
    ["Preis für geliehenes Geld", "Zins"], ["Private Vorsorge", "3. Säule"], ["Wenige Anbieter am Markt", "Oligopol"], ["Lohn vor allen Abzügen", "Bruttolohn"], ["Das Preisniveau sinkt", "Deflation"], ["Staatliche Vorsorge", "1. Säule"]],
  Französisch: [["la facture", "die Rechnung"], ["le délai", "die Frist"], ["le devis", "die Offerte"], ["la commande", "die Bestellung"], ["le bénéfice", "der Gewinn"], ["la réunion", "die Sitzung"], ["livrer", "liefern"],
    ["le fournisseur", "der Lieferant"], ["la perte", "der Verlust"], ["le salaire", "der Lohn"], ["la succursale", "die Filiale"], ["embaucher", "einstellen"], ["la pièce jointe", "der Anhang"], ["le contrat", "der Vertrag"],
    ["licencier", "entlassen"], ["le rendez-vous", "der Termin"]],
};
const ASK = Array.from({ length: 20 }, (_, i) => Object.entries(TOPICS).flatMap(([topic, list]) => (list[i] ? [{ topic, q: list[i][0], a: list[i][1], key: topic + ":" + list[i][0] }] : []))).flat();
const STEPS = [5, 10, 20, 50, 100, 200, 500, 1000];

const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const askOf = s => ASK.find(x => x.key === s.key) ?? ASK[0];
// Nomen zu Nomen, Verb zu Verb: die Wortart soll nichts verraten.
const kind = a => (/^(der|die|das) /.test(a) ? "nomen" : /^\d/.test(a) ? "säule" : "wort");
// Vier Antworten aus demselben Thema, bei jedem Zeichnen dieselben.
function answers(s) {
  const now = askOf(s), roll = dice(s.n * 7919 + 17), wrong = TOPICS[now.topic].map(x => x[1]).filter(a => a !== now.a);
  for (let i = wrong.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [wrong[i], wrong[j]] = [wrong[j], wrong[i]]; }
  wrong.sort((a, b) => (kind(b) === kind(now.a)) - (kind(a) === kind(now.a)));
  const four = wrong.slice(0, 3); four.splice(Math.floor(roll() * 4), 0, now.a);
  return four;
}
const two = s => { const all = answers(s), a = askOf(s).a, other = all.find(x => x !== a); return all.filter(x => x === a || x === other); };

const INK = "#EFE9DE", GRAY = "#EFE9DEB3", GROUND = "#242321", TILE = "#45423D", BRAND = "#FFC94D", GREEN = "#74DCAE", RED = "#FF9C9C";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, WIDE = { maxWidth: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const ROOT = { containerBackground: { linear: [GROUND, GROUND] }, tint: GREEN, color: INK, lineGap: 3, padding: 4, ...FULL };
const t = (s, font, o = {}) => Text(String(s), { font, color: INK, lineLimit: 1, ...o });
const gray = (s, font = 13, o = {}) => t(s, font, { color: GRAY, ...o });
const asks = (s, font, o = {}) => t(askOf(s).q, font, { design: "serif", weight: "medium", lineLimit: 2, ...FULL, frameAlign: "leading", accentable: true, ...o });
const next = ({ text = "Weiter", ...o } = {}) => Button({ action: "next" }, t(text, 15, { weight: "semibold", color: GROUND, background: INK, clip: "capsule", height: 40, ...WIDE, ...o }));
const run = s => (s.run ? s.run + " in Folge" : s.picked ? "Wieder von vorne" : "0 in Folge");

// Kalo, ein Taro-Keimling, aus Flächen im 96er-Raster. Die Augen sind Löcher (gegen den Uhrzeigersinn), so bleiben sie auch auf getönten Home-Bildschirmen sichtbar.
const draw = s => s.match(/[MLQCZ][^MLQCZ]*/g).map(c => [c[0], ...(c.slice(1).match(/-?[\d.]+/g) ?? []).map((n, i) => (i % 2 ? (n - 1) / 92 : (n - 9) / 78))]);
const oval = (x, y, a, b = a) => { const p = a * 0.55, q = b * 0.55; return `M${x} ${y - b}C${x - p} ${y - b} ${x - a} ${y - q} ${x - a} ${y}C${x - a} ${y + q} ${x - p} ${y + b} ${x} ${y + b}C${x + p} ${y + b} ${x + a} ${y + q} ${x + a} ${y}C${x + a} ${y - q} ${x + p} ${y - b} ${x} ${y - b}Z`; };
const smile = (x, y, r, deep) => `M${x - r} ${y}Q${x} ${y + deep} ${x + r} ${y}L${x + r - 1.6} ${y - 1.4}Q${x} ${y + deep - 4.6} ${x - r + 1.6} ${y - 1.4}Z`;
// Traurig: Brauen, die zur Mitte steigen, und ein Mund nach unten. Beides als Löcher, damit es ohne Farbe lesbar bleibt.
const frown = (x, y, r, deep) => `M${x + r} ${y}Q${x} ${y - deep} ${x - r} ${y}L${x - r + 1.6} ${y + 1.4}Q${x} ${y - deep + 4.6} ${x + r - 1.6} ${y + 1.4}Z`;
const BROWS = "M41 45.4L32.8 49.2L33.8 51.6L42 47.8ZM63.2 49.2L55 45.4L54 47.8L62.2 51.6Z", TEAR = "M34 63C36.4 66.3 37.6 68 37.6 69.8C37.6 71.8 36 73.4 34 73.4C32 73.4 30.4 71.8 30.4 69.8C30.4 68 31.6 66.3 34 63Z";
const eye = (x, look) => (look === "happy" ? `M${x - 3.6} 59.5Q${x} 53.5 ${x + 3.6} 59.5L${x + 5.4} 57.8Q${x} 48.5 ${x - 5.4} 57.8Z` : look === "closed" ? smile(x, 56, 5.4, 7) : look === "down" ? oval(x, 58.5, 3.8, 4) : oval(x, 56, 3.8, 5.4));
// growth: 0 Knospe, 1 Blatt, 2 zwei Blätter, 3 Blüte, wie in der App.
function kalo(mood, h, growth) {
  const sleep = mood === "sleep", sad = mood === "sad", low = sad || mood === "down", up = mood === "cheer", music = mood === "music", look = up || music || mood === "happy" ? "happy" : sleep ? "closed" : low ? "down" : "open", w = Math.round(h * 78 / 92);
  const part = (fill, ...d) => Path({ d: d.flatMap(draw), fill, width: w, height: h }), line = (stroke, size, d) => Path({ d: draw(d), stroke, lineWidth: size * w / 78, width: w, height: h }), hand = up ? 47 : sleep ? 78 : low ? 76 : 67;
  return ZStack({ align: "topLeading", width: w, height: h, label: { sleep: "Kalo schläft", cheer: "Kalo jubelt", music: "Kalo hört Musik", happy: "Kalo freut sich", down: "Kalo schaut zu Boden", sad: "Kalo ist traurig" }[mood] ?? "Kalo wartet" },
    line("#6EAB2A", 3.5, growth ? "M48 38Q48 28 52 23" + (growth > 1 ? "M47 37Q46 29 40 25" : "") : "M48 38Q48 32 49 28"),
    growth > 1 ? part("#6EAB2A", "M40 25C45.9 20.4 42.1 12.2 34.5 11.9C27.7 12 21.5 14.9 17.2 17.5C21.1 23.2 23.9 29.4 29.2 31.3C35.2 33.5 41.1 31.4 40 25Z") : null, part("#9BD94A", growth ? "M52 23C44.2 17.7 48.2 7.2 57.7 6.2C66.2 5.7 74.1 8.8 79.8 11.7C75.5 19.1 72.4 27 66 29.9C58.7 33.1 51.2 31 52 23Z" : "M49 31C42 28 43 18 52 14C57 21 56 28 49 31Z"),
    growth > 2 ? part("#FF7BD5", ...[0, 1, 2, 3, 4].map(i => oval(47 + 5 * Math.sin(i * 1.2566), 11 - 5 * Math.cos(i * 1.2566), 4.2))) : null, growth > 2 ? part("#FF8A5C", oval(47, 11, 3)) : null,
    part("#E5A62C", oval(37, 88, 7.5, 4.5), oval(59, 88, 7.5, 4.5), oval(sleep ? 23 : 18, hand, 6, 5), oval(sleep ? 73 : 78, hand, 6, 5)),
    part(BRAND, "M48 33C61 33 70 42 75 56C81 74 72 88 48 88C24 88 15 74 21 56C26 42 35 33 48 33Z", eye(38, look), eye(58, look), ...(sad ? [BROWS] : []), up ? "M43.5 62.5C43.5 69 52.5 69 52.5 62.5Z" : low ? frown(48, 67.5, 4, 5) : smile(48, 63.5, 4, 5)),
    h < 40 ? null : part("#FFE3A0", "M27 53C29.5 46 34 41 39.5 39L41 41.5C36 43.5 32 48 30 54Z"), part("#FF8A5C", oval(29.5, 65, 4, 2.6), oval(66.5, 65, 4, 2.6)),
    sad ? part("#8FD0F5", TEAR) : null,
    music ? line("#A39C90", 4, "M20 56C18 20 78 20 76 56") : null, music ? part("#FBF3E6", oval(19, 58, 6, 9.5), oval(77, 58, 6, 9.5)) : null,
    sleep ? line("#A39C90", 2.6, "M76 34L85 34L76 43L85 43") : null);
}
// Richtig: Kalo jubelt. Falsch: er schaut zu Boden, und wenn damit eine Serie ab drei Treffern reisst, ist er traurig. Ab drei Treffern freut er sich, ab fünf gibt es Musik.
const mood = s => (s.picked ? (s.picked === askOf(s).a ? "cheer" : s.lost >= 3 ? "sad" : "down") : s.run >= 5 ? "music" : s.run >= 3 ? "happy" : "open");

// Mit jedem Treffer in Folge wächst er: Blatt, zweites Blatt, Blüte.
const grown = s => (s.run >= 5 ? 3 : s.run >= 3 ? 2 : s.run ? 1 : 0);

// Ein Antwortfeld. Nach dem Tipp: richtig grün mit Haken, falsch gewählt rot mit Kreuz, der Rest tritt zurück.
function tile(s, a, height, font) {
  const right = a === askOf(s).a, mine = a === s.picked, on = s.picked && (right || mine), color = right ? GREEN : RED;
  const face = HStack({ spacing: 6, height, ...WIDE, padding: { horizontal: font > 13 ? 12 : 10 }, cornerRadius: 12, background: on ? (right ? "#203B33" : "#4B2A2D") : TILE },
    t(a, font, { weight: "semibold", color: on ? color : INK, ...LEFT }), on ? Icon(right ? "check" : "x", { label: right ? "richtig" : "falsch", font: font, weight: "bold", color }) : null);
  return s.picked ? VStack({ opacity: on ? 1 : 0.6 }, face) : Button({ action: "pick", args: { a } }, face);
}
// Der Balken läuft bis zur nächsten Marke: 5, 10, 20 …
const chain = (s, w) => { const goal = STEPS.find(x => x > s.run) ?? STEPS.at(-1); return VStack({ align: "leading", spacing: 6, width: w }, HStack({ spacing: 8 }, t(run(s), 15, { weight: "semibold", contentTransition: "numericText", ...LEFT }), gray("Rekord " + s.best, 15)),
  ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: "#EFE9DE2E", width: w, height: 8 }), Rectangle({ fill: INK, width: Math.min(1, s.run / goal) * w, height: 8 }))); };
const topics = (s, w) => VStack({ align: "leading", spacing: 12, width: w }, Object.entries(TOPICS).map(([name, list]) => { const n = list.filter(x => s.known[name + ":" + x[0]]).length;
  return VStack({ align: "leading", spacing: 6 }, HStack({ spacing: 8 }, t(name, 15, { weight: "semibold", ...LEFT }), gray(n + " von " + list.length + " gewusst", 15)),
    ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: "#EFE9DE2E", width: w, height: 8 }), Rectangle({ fill: GREEN, width: n / list.length * w, height: 8 }))); }));

widget = {
  layout: 2,
  initialState: { key: ASK[0].key, n: 1, picked: null, run: 0, best: 0, known: {}, retry: [], lost: 0 },
  actions: {
    pick(ctx, args) {
      const s = ctx.state, now = askOf(s); if (s.picked) return;
      s.picked = args.a;
      if (args.a === now.a) { s.run += 1; s.best = Math.max(s.best, s.run); s.known[now.key] = 1; }
      else { s.lost = s.run; s.run = 0; delete s.known[now.key]; s.retry = [...s.retry.filter(x => x.key !== now.key), { key: now.key, at: s.n + 4 }].slice(-20); }
    },
    // Falsche Fragen kommen nach drei anderen zurück, sonst geht es der Reihe nach durch alle Themen.
    next(ctx) {
      const s = ctx.state; if (!s.picked) return;
      s.n += 1; s.picked = null; s.lost = 0;
      const back = s.retry.find(x => x.at <= s.n && x.key !== s.key);
      if (back) { s.retry = s.retry.filter(x => x !== back); s.key = back.key; return; }
      s.pos = ((s.pos ?? 0) + 1) % ASK.length;
      if (ASK[s.pos].key === s.key) s.pos = (s.pos + 1) % ASK.length;
      s.key = ASK[s.pos].key;
    },
  },
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const s = ctx.state, now = askOf(s), f = ctx.family, w = ctx.width - 40, long = now.q.length > 14, ok = s.picked === now.a;
    if (f === "small") return VStack({ ...ROOT, align: "leading", spacing: 0 }, asks(s, now.q.length > 20 ? 13 : long ? 15 : 17, { height: 42, maxHeight: undefined }), Spacer({ minLength: 4 }),
      VStack({ spacing: 8, margin: { horizontal: -4, bottom: -4 } }, s.picked ? [t(now.a, 13, { weight: "semibold", color: ok ? GREEN : INK, height: 36, ...LEFT, padding: { horizontal: 10 }, cornerRadius: 12, background: ok ? "#203B33" : "#4B2A2D" }),
        next({ height: 36, font: 13, text: ok ? "Richtig, weiter" : "Falsch, weiter" })]
        : two(s).map(a => tile(s, a, 36, 13))));
    const all = answers(s), pairs = (h, font) => Grid({ hSpacing: 8, vSpacing: 8, margin: { horizontal: -4 } }, GridRow(tile(s, all[0], h, font), tile(s, all[1], h, font)), GridRow(tile(s, all[2], h, font), tile(s, all[3], h, font)));
    if (f === "medium") return VStack({ ...ROOT, align: "leading", spacing: 8 }, HStack({ spacing: 8, height: 38 }, asks(s, now.q.length > 18 ? 13 : now.q.length > 12 ? 15 : 20, { lineGap: 0 }), kalo(mood(s), 38, grown(s)),
      VStack({ width: 84, height: 38, margin: { trailing: -4 } }, s.picked ? next({ height: 36 }) : gray(run(s), 13, { ...FULL, frameAlign: "trailing", padding: { trailing: 4 } }))), VStack({ margin: { bottom: -4 } }, pairs(36, 13)));
    const head = HStack({ spacing: 8, align: "top" }, VStack({ align: "leading", spacing: 0, ...WIDE }, gray(now.topic, 15), asks(s, long ? 20 : 28, { maxHeight: undefined, height: 60 })), kalo(mood(s), 60, grown(s)));
    const rows = h => VStack({ spacing: 8, margin: { horizontal: -4 } }, all.map(a => tile(s, a, h, 15)));
    const foot = width => VStack({ align: "leading", width, height: 40 }, s.picked ? VStack({ margin: { horizontal: -4 } }, next()) : chain(s, width));
    if (f === "extraWide") { const half = Math.floor((w - 32) / 2);
      return HStack({ ...ROOT, spacing: 32, align: "top" }, VStack({ align: "leading", spacing: 0, width: half, maxHeight: "infinity" }, head, Spacer({ minLength: 8 }), VStack({ margin: { bottom: -4 } }, rows(50))),
        VStack({ align: "leading", spacing: 0, width: half, maxHeight: "infinity" }, chain(s, half), Spacer({ minLength: 16 }), topics(s, half), Spacer({ minLength: 16 }), s.picked ? next() : gray("Frage " + s.n, 15, { height: 40 }))); }
    if (f === "large") return VStack({ ...ROOT, align: "leading", spacing: 0 }, head, Spacer({ minLength: 4 }), rows(38), Spacer({ minLength: 8 }), foot(w));
    return VStack({ ...ROOT, align: "leading", spacing: 0 }, head, Spacer({ minLength: 8 }), rows(44), Spacer({ minLength: 12 }), foot(w), Spacer({ minLength: 16 }), topics(s, w));
  },
};
