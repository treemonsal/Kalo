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

const INK = "#EFE9DE", GRAY = "#EFE9DEB3", GROUND = "#242321", TILE = "#45423D", GREEN = "#74DCAE", RED = "#FF9C9C";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, WIDE = { maxWidth: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const ROOT = { containerBackground: { linear: [GROUND, GROUND] }, tint: GREEN, color: INK, lineGap: 3, padding: 4, ...FULL };
const t = (s, font, o = {}) => Text(String(s), { font, color: INK, lineLimit: 1, ...o });
const gray = (s, font = 13, o = {}) => t(s, font, { color: GRAY, ...o });
const asks = (s, font, o = {}) => t(askOf(s).q, font, { design: "serif", weight: "medium", lineLimit: 2, ...FULL, frameAlign: "leading", accentable: true, ...o });
const next = ({ text = "Weiter", ...o } = {}) => Button({ action: "next" }, t(text, 15, { weight: "semibold", color: GROUND, background: INK, clip: "capsule", height: 40, ...WIDE, ...o }));
const run = s => (s.run ? s.run + " in Folge" : s.picked ? "Wieder von vorne" : "0 in Folge");

// Ein Antwortfeld. Nach dem Tipp: richtig grün mit Haken, falsch gewählt rot mit Kreuz, der Rest tritt zurück.
function tile(s, a, height, font) {
  const right = a === askOf(s).a, mine = a === s.picked, on = s.picked && (right || mine), color = right ? GREEN : RED;
  const face = HStack({ spacing: 6, height, ...WIDE, padding: { horizontal: font > 13 ? 12 : 10 }, cornerRadius: 12, background: on ? (right ? "#203B33" : "#4B2A2D") : TILE },
    t(a, font, { weight: "semibold", color: on ? color : INK, ...LEFT }), on ? Icon(right ? "check" : "x", { label: right ? "richtig" : "falsch", font: font, weight: "bold", color }) : null);
  return s.picked ? VStack({ opacity: on ? 1 : 0.6 }, face) : Button({ action: "pick", args: { a } }, face);
}
// Der Balken läuft bis zur nächsten Marke: 5, 10, 20 …
const chain = (s, w) => { const goal = STEPS.find(x => x > s.run) ?? STEPS.at(-1); return VStack({ align: "leading", spacing: 6, width: w }, HStack({ spacing: 8 }, t(run(s), 15, { weight: "semibold", contentTransition: "numericText", ...LEFT }), gray("Rekord " + s.best, 15)),
  ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: "#EFE9DE2E", width: w, height: 8 }), Rectangle({ fill: GREEN, width: Math.min(1, s.run / goal) * w, height: 8 }))); };
const topics = (s, w) => VStack({ align: "leading", spacing: 12, width: w }, Object.entries(TOPICS).map(([name, list]) => { const n = list.filter(x => s.known[name + ":" + x[0]]).length;
  return VStack({ align: "leading", spacing: 6 }, HStack({ spacing: 8 }, t(name, 15, { weight: "semibold", ...LEFT }), gray(n + " von " + list.length + " gewusst", 15)),
    ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: "#EFE9DE2E", width: w, height: 8 }), Rectangle({ fill: GREEN, width: n / list.length * w, height: 8 }))); }));

widget = {
  layout: 2,
  initialState: { key: ASK[0].key, n: 1, picked: null, run: 0, best: 0, known: {}, retry: [] },
  actions: {
    pick(ctx, args) {
      const s = ctx.state, now = askOf(s); if (s.picked) return;
      s.picked = args.a;
      if (args.a === now.a) { s.run += 1; s.best = Math.max(s.best, s.run); s.known[now.key] = 1; }
      else { s.run = 0; delete s.known[now.key]; s.retry = [...s.retry.filter(x => x.key !== now.key), { key: now.key, at: s.n + 4 }].slice(-20); }
    },
    // Falsche Fragen kommen nach drei anderen zurück, sonst geht es der Reihe nach durch alle Themen.
    next(ctx) {
      const s = ctx.state; if (!s.picked) return;
      s.n += 1; s.picked = null;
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
    if (f === "medium") return VStack({ ...ROOT, align: "leading", spacing: 8 }, HStack({ spacing: 8, height: 38 }, asks(s, now.q.length > 24 ? 13 : long ? 15 : 20),
      VStack({ width: 84, height: 38, margin: { trailing: -4 } }, s.picked ? next({ height: 36 }) : gray(run(s), 13, { ...FULL, frameAlign: "trailing", padding: { trailing: 4 } }))), VStack({ margin: { bottom: -4 } }, pairs(36, 13)));
    const head = [gray(now.topic, 15), asks(s, long ? 20 : 28, { maxHeight: undefined, height: 60 })];
    const rows = h => VStack({ spacing: 8, margin: { horizontal: -4 } }, all.map(a => tile(s, a, h, 15)));
    const foot = width => VStack({ align: "leading", width, height: 40 }, s.picked ? VStack({ margin: { horizontal: -4 } }, next()) : chain(s, width));
    if (f === "extraWide") { const half = Math.floor((w - 32) / 2);
      return HStack({ ...ROOT, spacing: 32, align: "top" }, VStack({ align: "leading", spacing: 0, width: half, maxHeight: "infinity" }, head, Spacer({ minLength: 8 }), VStack({ margin: { bottom: -4 } }, rows(50))),
        VStack({ align: "leading", spacing: 0, width: half, maxHeight: "infinity" }, chain(s, half), Spacer({ minLength: 16 }), topics(s, half), Spacer({ minLength: 16 }), s.picked ? next() : gray("Frage " + s.n, 15, { height: 40 }))); }
    if (f === "large") return VStack({ ...ROOT, align: "leading", spacing: 0 }, head, Spacer({ minLength: 4 }), rows(38), Spacer({ minLength: 8 }), foot(w));
    return VStack({ ...ROOT, align: "leading", spacing: 0 }, head, Spacer({ minLength: 8 }), rows(44), Spacer({ minLength: 12 }), foot(w), Spacer({ minLength: 16 }), topics(s, w));
  },
};
