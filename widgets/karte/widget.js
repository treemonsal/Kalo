// Kalo Karte: eine Karteikarte auf dem Home-Bildschirm. Umdrehen, bewerten, die nächste kommt.
// Eigene Karten: in TOPICS ergänzen, [Frage, Antwort], kein Wort länger als 12 Buchstaben.
const GOAL = 10;
const TOPICS = {
  Englisch: [["invoice", "die Rechnung"], ["supplier", "der Lieferant"], ["deadline", "die Frist"], ["revenue", "der Umsatz"], ["to postpone", "verschieben"], ["quote", "die Offerte"],
    ["in advance", "im Voraus"], ["profit", "der Gewinn"], ["warehouse", "das Lager"], ["on behalf of", "im Namen von"], ["complaint", "die Reklamation"], ["to cancel", "absagen, stornieren"],
    ["employer", "der Arbeitgeber"], ["salary", "der Lohn"], ["to attach", "beifügen, anhängen"], ["discount", "der Rabatt"], ["to agree on", "sich einigen auf"], ["branch", "die Filiale"],
    ["competitor", "der Konkurrent"], ["to apply for", "sich bewerben um"], ["expenses", "die Ausgaben"], ["to increase", "zunehmen, erhöhen"], ["meeting minutes", "das Protokoll"], ["to look forward to", "sich freuen auf"]],
  Wirtschaft: [["Liquidität", "Fähigkeit, Rechnungen zu zahlen"], ["Skonto", "Abzug bei rascher Zahlung"], ["Bilanz", "Aktiven und Passiven am Stichtag"], ["Inflation", "Das Preisniveau steigt"], ["Debitor", "Kunde, der uns Geld schuldet"],
    ["Aufwand", "Wertverzehr, etwa Löhne"], ["Monopol", "Nur ein Anbieter am Markt"], ["Dividende", "Gewinnanteil für Aktionäre"], ["2. Säule", "Berufliche Vorsorge"], ["Abschreibung", "Wertverlust einer Anlage"],
    ["Kartell", "Absprache unter Konkurrenten"], ["Nettolohn", "Lohn nach allen Abzügen"], ["Rezession", "Die Wirtschaft schrumpft"], ["Inventar", "Liste der Bestände und Schulden"], ["Zins", "Preis für geliehenes Geld"],
    ["3. Säule", "Private Vorsorge"], ["Oligopol", "Wenige Anbieter am Markt"], ["Bruttolohn", "Lohn vor allen Abzügen"], ["Deflation", "Das Preisniveau sinkt"], ["1. Säule", "Staatliche Vorsorge"]],
  Französisch: [["la facture", "die Rechnung"], ["le délai", "die Frist"], ["le devis", "die Offerte"], ["la commande", "die Bestellung"], ["le bénéfice", "der Gewinn"], ["la réunion", "die Sitzung"],
    ["livrer", "liefern"], ["le fournisseur", "der Lieferant"], ["la perte", "der Verlust"], ["le salaire", "der Lohn"], ["la succursale", "die Filiale"], ["embaucher", "einstellen"],
    ["la pièce jointe", "der Anhang"], ["le contrat", "der Vertrag"], ["licencier", "entlassen"], ["le rendez-vous", "der Termin"]],
};
// Die Themen wechseln sich ab.
const CARDS = Array.from({ length: 24 }, (_, i) => Object.entries(TOPICS).flatMap(([topic, list]) => (list[i] ? [{ topic, front: list[i][0], back: list[i][1] }] : []))).flat();
const WAIT = [0, 1, 3, 7, 14, 30, 60];   // Tage bis zur nächsten Wiederholung, je Stufe

const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const weekOf = (day, firstWeekday = 0) => daysFrom(day - (partsOf(day).weekday - firstWeekday + 7) % 7, 7);
// Der neue Tag, Kalos Aufstehen um 6 und seine Bettzeit um 22 Uhr.
const moments = (now, n = 3) => { const d = new Date(now); return Array.from({ length: n + 1 }, (_, i) => [0, 6, 22].map(hour => ({ at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, hour).getTime() + 1000, state: {} }))).flat().filter(x => x.at > now); };
const streak = (markOf, today) => { if (markOf(today) === false) return 0; let n = 0; for (let day = markOf(today) ? today : today - 1; markOf(day) && n < 3660; day--) n++; return n; };

const today = ctx => dayOf(ctx.now, ctx.timeZone);
const cardOf = s => CARDS.find(c => c.front === s.card) ?? CARDS[0];
const doneToday = ctx => ctx.state.log[today(ctx)] ?? 0;
const serie = ctx => streak(day => ctx.state.log[day] > 0 || undefined, today(ctx));
const sits = (s, topic) => CARDS.filter(c => (!topic || c.topic === topic) && s.cards[c.front]?.box >= 2).length;
// Zuerst Fälliges, dann Neues, sonst was am frühesten wieder dran ist. «Noch nicht» kommt nach drei anderen Karten zurück.
function pick(s, day) {
  const rest = CARDS.filter(c => c.front !== s.card), rec = c => s.cards[c.front];
  const early = (a, b) => rec(a).due - rec(b).due || rec(a).at - rec(b).at;
  const due = rest.filter(c => rec(c)?.due <= day && s.total - rec(c).at >= 3).sort(early);
  return (due[0] ?? rest.find(c => !rec(c)) ?? rest.sort(early)[0]).front;
}

const INK = "#EFE9DE", GRAY = "#EFE9DEB3", GROUND = "#242321", CARD = "#383633", BRAND = "#FFC94D", GREEN = "#74DCAE", ORANGE = "#FF9A45";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, WIDE = { maxWidth: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const ROOT = { containerBackground: { linear: [GROUND, GROUND] }, tint: GREEN, color: INK, lineGap: 3, padding: 4, ...FULL };
const t = (s, font, o = {}) => Text(String(s), { font, color: INK, lineLimit: 1, ...o });
const gray = (s, font = 13, o = {}) => t(s, font, { color: GRAY, ...o });
const word = (s, font, o = {}) => t(s, font, { design: "serif", weight: "medium", lineLimit: 3, ...o });
const pill = (label, action, args, ink, ground, o = {}) => Button({ action, args, hidden: o.hidden }, t(label, 15, { weight: "semibold", color: ink, background: ground, clip: "capsule", height: 40, ...WIDE, ...o, hidden: undefined }));
const flip = o => pill("Umdrehen", "flip", undefined, GROUND, INK, o);
const known = o => pill("Kann ich", "rate", { known: true }, GREEN, "#203B33", o);
const again = o => pill("Noch nicht", "rate", { known: false }, ORANGE, "#4A3619", o);
const back = (s, o) => pill("Rückgängig", "undo", undefined, INK, CARD, { weight: "regular", hidden: !s.undo, ...o });
const icon = (name, label, known, ink, ground) => Button({ action: "rate", args: { known } }, Icon(name, { label, font: 17, weight: "bold", color: ink, background: ground, clip: "capsule", height: 36, ...WIDE }));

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
const hourOf = ctx => +formatOf("en-US", { timeZone: ctx.timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date(ctx.now));
// Was Kalo gerade macht: jubeln nach «Kann ich», zu Boden schauen nach «Noch nicht», nachts schlafen, nach dem Tagesziel Musik hören.
// Nach drei Tagen ohne eine Karte ist er traurig, bis zur ersten Karte.
const pause = ctx => { const last = Math.max(...Object.keys(ctx.state.log).map(Number)); return Number.isFinite(last) ? today(ctx) - last : 0; };
const mood = ctx => { const s = ctx.state, u = s.undo, hour = hourOf(ctx), rated = !s.back && u?.day === today(ctx) && s.cards[u.card]?.at === s.total && doneToday(ctx) !== GOAL;
  return hour >= 22 || hour < 6 ? "sleep" : rated ? (s.cards[u.card].box > 0 ? "cheer" : "down") : doneToday(ctx) >= GOAL ? "music" : pause(ctx) >= 3 ? "sad" : "open"; };

const grown = ctx => { const n = doneToday(ctx); return n >= GOAL ? 3 : n * 2 >= GOAL ? 2 : n ? 1 : 0; };

// Der Stapel: die Kanten dahinter sind die Karten, die heute noch fehlen.
function stack(ctx, w, h, size) {
  const s = ctx.state, c = cardOf(s), left = GOAL - doneToday(ctx);
  const edge = (inset, down, fill, on) => RoundedRectangle({ radius: 16, fill, width: w - inset * 2, height: h + down, hidden: !on });
  return Button({ action: "flip" }, ZStack({ align: "top", width: w, height: h + 10 }, edge(16, 10, "#302E2B", left > 2), edge(8, 5, "#3A3834", left > 1),
    VStack({ align: "leading", spacing: 4, width: w, height: h, padding: 14, background: "#45423D", cornerRadius: 16 },
      gray(s.back ? c.front : c.topic, 13, LEFT), word(s.back ? c.back : c.front, (s.back ? c.back : c.front).length > 20 ? (size > 20 ? 20 : 17) : size, { ...FULL, frameAlign: "leading" }))));
}
const goalLine = ctx => { const n = doneToday(ctx); return n >= GOAL ? "Ziel erreicht" : "Heute " + n + " von " + GOAL; };
const goalShort = ctx => { const n = doneToday(ctx); return n >= GOAL ? "Geschafft" : "Heute " + n + "/" + GOAL; };
const goalBar = (ctx, w) => ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: "#EFE9DE2E", width: w, height: 8 }), Rectangle({ fill: doneToday(ctx) >= GOAL ? GREEN : INK, width: Math.min(1, doneToday(ctx) / GOAL) * w, height: 8, accentable: true }));
const serieLine = ctx => { const n = serie(ctx); return n ? n + (n === 1 ? " Tag Serie" : " Tage Serie") : "Serie startet heute"; };
// Die Woche: jeder Tag ein Punkt, der mit den gelernten Karten zur Säule wächst. Grün heisst Ziel erreicht.
function week(ctx, w) {
  const now = today(ctx), cell = Math.floor(w / 7);
  const days = weekOf(now, 1).filter(day => ctx.state.log[day] > 0).length;
  return ZStack({ width: w, label: days + (days === 1 ? " Lerntag" : " Lerntage") + " diese Woche" }, HStack({ spacing: 0, width: w }, weekOf(now, 1).map((day, i) => { const n = Math.min(ctx.state.log[day] ?? 0, GOAL);
    return VStack({ spacing: 4, width: cell }, ZStack({ align: "bottom", width: 14, height: 30 }, Capsule({ width: 14, height: Math.max(14, n / GOAL * 30), fill: n >= GOAL ? GREEN : n ? INK : "#EFE9DE33" })),
      t("MDMDFSS"[i], 13, { color: day === now ? INK : GRAY, weight: day === now ? "bold" : "regular" })); })));
}
const topics = (s, w) => VStack({ align: "leading", spacing: 12, width: w }, Object.entries(TOPICS).map(([name, list]) => VStack({ align: "leading", spacing: 6 },
  HStack({ spacing: 8 }, t(name, 15, { weight: "semibold", ...LEFT }), gray(sits(s, name) + " von " + list.length + " sitzen", 15)),
  ZStack({ align: "leading", width: w, height: 8, clip: "capsule" }, Rectangle({ fill: "#EFE9DE2E", width: w, height: 8 }), Rectangle({ fill: GREEN, width: sits(s, name) / list.length * w, height: 8 })))));
const controls = s => VStack({ margin: { horizontal: -4 } }, HStack({ spacing: 8 }, s.back ? [again(), known()] : [back(s), flip()]));
const summary = (ctx, w) => VStack({ align: "leading", spacing: 8, width: w }, HStack({ spacing: 12, height: 52 }, kalo(mood(ctx), 52, grown(ctx)), VStack({ align: "leading", spacing: 7, ...LEFT }, t(serieLine(ctx), 17, { weight: "semibold" }), gray(goalLine(ctx), 15))), week(ctx, w));

widget = {
  layout: 2,
  initialState: { card: CARDS[0].front, back: false, cards: {}, log: {}, total: 0, undo: null },
  refreshMinutes: 720,
  timeline: ctx => moments(ctx.now),
  actions: {
    flip(ctx) { ctx.state.back = !ctx.state.back; },
    rate(ctx, args) {
      const s = ctx.state, day = today(ctx), old = s.cards[s.card] ?? null, box = args?.known ? Math.min((old?.box ?? 0) + 1, WAIT.length - 1) : 0;
      s.undo = { card: s.card, old, day };
      s.total += 1; s.log[day] = (s.log[day] ?? 0) + 1;
      s.cards[s.card] = { box, due: day + WAIT[box], at: s.total };
      for (const key of Object.keys(s.log)) if (+key < day - 400) delete s.log[key];
      s.card = pick(s, day); s.back = false;
    },
    undo(ctx) {
      const s = ctx.state, u = s.undo; if (!u) return;
      if (u.old) s.cards[u.card] = u.old; else delete s.cards[u.card];
      s.log[u.day] -= 1; if (s.log[u.day] < 1) delete s.log[u.day];
      s.total -= 1; s.card = u.card; s.back = true; s.undo = null;
    },
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => Gauge({ value: Math.min(doneToday(ctx), GOAL), max: GOAL, valueLabel: String(doneToday(ctx)), label: "Karten", style: "circularCapacity" }),
    rectangular: ctx => VStack({ align: "leading", spacing: 3, maxWidth: "infinity", frameAlign: "leading" }, Text(serieLine(ctx), { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(goalLine(ctx), { font: 15, lineLimit: 1 }), Progress({ value: Math.min(doneToday(ctx), GOAL), total: GOAL })),
    inline: ctx => Text(Math.min(doneToday(ctx), 999) + " von " + GOAL + " Karten"),
  },
  render(ctx) {
    const s = ctx.state, c = cardOf(s), f = ctx.family, w = ctx.width - 40;
    if (f === "small") {
      const text = s.back ? c.back : c.front, long = Math.max(...text.split(" ").map(x => x.length)), size = text.length > 18 || long > 11 ? 15 : long > 9 ? 17 : 20;
      return VStack({ ...ROOT, align: "leading", spacing: 0 }, HStack({ spacing: 4, height: s.back ? 22 : 28 }, gray(s.back ? c.front : goalShort(ctx), 13, LEFT), s.back ? null : kalo(mood(ctx), 28, grown(ctx))), word(text, size, { ...FULL, frameAlign: "leading" }),
        VStack({ margin: { horizontal: -4, bottom: -4 }, padding: { top: 4 } }, HStack({ spacing: 8 }, s.back ? [icon("x", "Noch nicht", false, ORANGE, "#4A3619"), icon("check", "Kann ich", true, GREEN, "#203B33")]
          : [flip({ height: 36, font: 13 }), Button({ action: "undo", hidden: !s.undo }, Icon("arrow-bend-up-left", { label: "Rückgängig", font: 17, color: GRAY, width: 32, height: 36 }))])));
    }
    if (f === "medium") { const col = 118;
      return HStack({ ...ROOT, spacing: 14, align: "top" }, VStack({ margin: { leading: -4, top: -4, bottom: -4 } }, stack(ctx, w - col - 14 + 4, 120, 20)),
        VStack({ align: "leading", spacing: 0, width: col, maxHeight: "infinity" }, HStack({ spacing: 6, height: 36 }, kalo(mood(ctx), 36, grown(ctx)), VStack({ align: "leading", spacing: 5, width: col - 38 }, gray(goalShort(ctx), 13), goalBar(ctx, col - 38))), Spacer({ minLength: 4 }),
          VStack({ spacing: 8, margin: { trailing: -4, bottom: -4 } }, s.back ? [known({ height: 38 }), again({ height: 38 })] : [flip({ height: 38 }), back(s, { height: 38 })]))); }
    const place = (width, h) => VStack({ margin: { horizontal: -4, top: -4 } }, stack(ctx, width + 8, h, 28));
    if (f === "extraWide") { const half = Math.floor((w - 32) / 2);
      return HStack({ ...ROOT, spacing: 32, align: "top" }, VStack({ align: "leading", spacing: 12, width: half, maxHeight: "infinity" }, place(half, 258), controls(s)),
        VStack({ align: "leading", spacing: 0, width: half, maxHeight: "infinity" }, summary(ctx, half), Spacer({ minLength: 16 }), topics(s, half))); }
    const xl = f === "extraLarge";
    return VStack({ ...ROOT, align: "leading", spacing: 0 }, place(w, xl ? 184 : 138), VStack({ padding: { top: 10 } }, controls(s)), Spacer({ minLength: 12 }), summary(ctx, w),
      xl ? [Spacer({ minLength: 16 }), topics(s, w)] : null);
  },
};
