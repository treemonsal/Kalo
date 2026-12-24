import assert from "node:assert/strict";
import test from "node:test";
import type { Card } from "../lib/learning.ts";
import { SAMPLE_SET } from "../lib/sample.ts";
import { isTalkDraft, listener, talkMinutes, tokens } from "../lib/talk.ts";

const card = (front: string, back: string, extra: Partial<Card> = {}): Card => ({ id: front, front, back, frontAliases: [], backAliases: [], starred: false, ...extra });
const hear = (cards: Card[], text: string) => Object.fromEntries([...listener(cards)(text)].map(([id, heard]) => [id, heard.verdict]));
const accounting = SAMPLE_SET.cards.map(item => card(item.front, item.back));

test("Plapperprobe erkennt eine frei erzählte Buchhaltung, auch mit anderen Endungen und Zusammensetzungen", () => {
  const heard = hear(accounting, `Also, in der Bilanz stehen sich die Aktiven und die Passiven an einem Stichtag gegenüber. Die Aktiven sind das Vermögen
    der Firma, die Passiven zeigen das Fremdkapital und das Eigenkapital. Bei einem Konto ist das Soll links und das Haben rechts.
    Debitoren sind Forderungen, also Kunden, die noch nicht bezahlt haben.`);
  assert.deepEqual(heard, { Aktiven: "said", Passiven: "said", Soll: "said", Haben: "said", Bilanz: "said", Erfolgsrechnung: "missing",
    Debitoren: "said", Kreditoren: "missing", "Liquidität": "missing", Abschreibung: "missing" });
});

test("Plapperprobe unterscheidet genannt, erklärt und vergessen", () => {
  assert.equal(hear(accounting, "Die Liquidität ist auch wichtig.").Liquidität, "term");
  assert.equal(hear(accounting, "Wichtig ist die Zahlungsfähigkeit eines Unternehmens.").Liquidität, "answer");
  assert.equal(hear(accounting, "Liquidität heisst, dass ein Unternehmen zahlungsfähig ist, also die Zahlungsfähigkeit.").Liquidität, "said");
  assert.equal(hear([card("Rechtsfähigkeit", "Rechte und Pflichten haben")], "Rechtsfähig ist jeder, der Rechte und Pflichten hat").Rechtsfähigkeit, "said");
  assert.ok(Object.values(hear(accounting, "")).every(verdict => verdict === "missing"));
});

test("Plapperprobe zählt Alltagswörter nicht als Begriff: «wir haben» ist nicht das Haben", () => {
  assert.equal(hear(accounting, "Wir haben das in der Schule angeschaut und ich soll es erklären.").Haben, "missing");
  assert.equal(hear(accounting, "Wir haben das in der Schule angeschaut und ich soll es erklären.").Soll, "missing");
  assert.equal(hear(accounting, "Soll und Haben sind die Seiten eines Kontos.").Haben, "missing", "was beide Karten teilen, beweist keine");
});

test("Plapperprobe verlangt Begriff und Antwort nahe beieinander", () => {
  const cards = [card("Debitoren", "Forderungen"), card("Kreditoren", "Verbindlichkeiten"), card("Saldo", "Unterschied")];
  assert.equal(hear(cards, "Debitoren sind Forderungen").Debitoren, "said");
  assert.equal(hear(cards, "Debitoren gibt es. " + "Und dann erzähle ich lange von anderen Themen weiter. ".repeat(8) + "Forderungen gibt es auch.").Debitoren, "term");
});

test("Plapperprobe verwechselt Verkäufer und Käufer nicht und verzeiht Vertipper", () => {
  const parties = [card("Käufer", "zahlt den Preis"), card("Verkäufer", "liefert die Ware"), card("Kaufvertrag", "Käufer und Verkäufer einigen sich")];
  const heard = hear(parties, "Der Verkäufer liefert die Ware.");
  assert.equal(heard.Verkäufer, "said");
  assert.equal(heard.Käufer, "missing");
  assert.equal(hear(accounting, "Abschreibnug ist die Wertverminderung vom Anlagevermögen").Abschreibung, "said");
  assert.equal(hear(accounting, "Die Erfolgs Rechnung stellt Aufwand und Ertrag gegenüber, über einen Zeitraum").Erfolgsrechnung, "said", "das Diktat trennt lange Wörter");
});

test("Plapperprobe kennt Abkürzungen, die üblichen und die eigenen des Sets", () => {
  const cards = [card("SNB", "sorgt für stabile Preise"), card("Welches Gesetz regelt Verträge?", "das OR"), card("LAP", "Lehrabschlussprüfung"),
    card("Qualifikationsverfahren (QV)", "die Prüfung am Ende der Lehre"), card("Zeitpunkt des QV", "im Juni")];
  const heard = hear(cards, "Die Nationalbank sorgt dafür, dass die Preise stabil bleiben. Verträge regelt das Obligationenrecht. Das QV ist die Prüfung am Schluss der Lehre. Der Zeitpunkt vom Qualifikationsverfahren ist im Juni.");
  assert.deepEqual(heard, { SNB: "said", "Welches Gesetz regelt Verträge?": "said", LAP: "missing", "Qualifikationsverfahren (QV)": "said", "Zeitpunkt des QV": "said" });
  assert.equal(hear(cards, "Die Lehrabschlussprüfung ist bald").LAP, "answer", "wer nur die lange Form sagt, hat die Abkürzung nicht genannt");
  assert.equal(hear(cards, "Die LAP ist die Lehrabschlussprüfung").LAP, "said");
});

test("Plapperprobe fragt nach, wenn eine Aussage verdreht oder verneint klingt", () => {
  const cards = [card("Debitoren", "Forderungen"), card("Kreditoren", "Verbindlichkeiten"), card("Aktiven", "Vermögen"), card("Rücktritt", "ohne Grund nicht erlaubt")];
  const swapped = listener(cards)("Debitoren sind Verbindlichkeiten, Kreditoren sind Forderungen.");
  assert.deepEqual(swapped.get("Debitoren"), { verdict: "unsure", quote: "Debitoren sind Verbindlichkeiten, Kreditoren sind Forderungen" });
  assert.equal(swapped.get("Kreditoren")?.verdict, "unsure");
  const dictated = "ich erzähle jetzt einfach mal alles was mir zu diesem Thema noch einfällt und Debitoren sind Verbindlichkeiten und Kreditoren sind Forderungen und mehr weiss ich gerade nicht";
  assert.equal(listener(cards)(dictated).get("Debitoren")?.quote, "und Kreditoren sind Forderungen", "ohne Satzzeichen steht nur das Stück da");
  assert.equal(hear(cards, "Debitoren sind Forderungen und Kreditoren sind Verbindlichkeiten").Debitoren, "said");
  assert.equal(hear(cards, "Debitoren, das sind Forderungen. Kreditoren, das sind Verbindlichkeiten.").Kreditoren, "said");
  assert.equal(hear(cards, "Debitoren sind Verbindlichkeiten, nein, Debitoren sind Forderungen").Debitoren, "said", "wer sich verbessert, hat es gewusst");
  assert.equal(hear(cards, "Aktiven sind nicht das Vermögen").Aktiven, "unsure");
  assert.equal(hear(cards, "Aktiven sind nicht nur das Vermögen").Aktiven, "said");
  assert.equal(hear(cards, "Ich weiss nicht mehr alles, aber Aktiven sind das Vermögen").Aktiven, "said");
  assert.equal(hear(cards, "Ein Rücktritt ist ohne Grund nicht erlaubt").Rücktritt, "said", "die Karte verneint selber");
});

test("Plapperprobe: Fragen, Zahlen, Umlaute, Notizen in Klammern und Varianten", () => {
  const cards = [card("Wann wurde der Bundesstaat gegründet?", "1848"), card("Wie viele Kammern hat das Parlament?", "2"), card("Frist für Mängelrügen", "sofort (OR 201)"),
    card("la matière (école)", "das Schulfach"), card("Verjährung", "10 Jahre", { backAliases: ["zehn Jahre nach OR 127"] })];
  const heard = hear(cards, "1848 wurde die Schweiz ein Bundesstaat. Das Parlament hat zwei Kammern. Eine Maengelruege muss man in der Frist sofort machen. La matière ist das Schulfach. Die Verjaehrung ist zehn Jahre.");
  assert.deepEqual(Object.values(heard), ["said", "said", "said", "said", "said"]);
  assert.equal(hear(cards, "1847 wurde die Schweiz ein Bundesstaat")["Wann wurde der Bundesstaat gegründet?"], "missing", "eine Jahreszahl ist nie ein Vertipper");
  assert.equal(hear(cards, "Ich habe zwei Brüder")["Wie viele Kammern hat das Parlament?"], "answer");
});

test("Plapperprobe: Karten aus Zeichen hängen an der Seite, die man sagen kann", () => {
  const cards = [card("∑", "Summe"), card("Wurzel", "√"), card("→", "⇒")];
  assert.deepEqual(hear(cards, "Die Summe und die Wurzel"), { "∑": "said", Wurzel: "said", "→": "missing" });
});

test("Plapperprobe versteht Vokabeln in beiden Sprachen", () => {
  const words = [card("die Rechnung", "invoice"), card("die Frist", "deadline"), card("liefern", "to deliver"), card("das Angebot", "offer")];
  assert.deepEqual(Object.values(hear(words, "Rechnung heisst invoice, deadlines sind Fristen, we deliver heisst wir liefern, und offer weiss ich noch")), ["said", "said", "said", "answer"]);
});

test("Plapperprobe: lange Antworten müssen nicht wörtlich kommen", () => {
  const long = card("Rechtsfähigkeit", "Die Fähigkeit, Träger von Rechten und Pflichten zu sein. Sie beginnt mit der vollendeten Geburt, endet mit dem Tod und steht allen Menschen in gleicher Weise zu.");
  assert.equal(hear([long, ...accounting], "Rechtsfähigkeit heisst, dass man Rechte und Pflichten haben kann, von der Geburt bis zum Tod").Rechtsfähigkeit, "said");
  assert.equal(hear([long, ...accounting], "Rechtsfähigkeit hat mit der Geburt zu tun").Rechtsfähigkeit, "term");
});

test("Plapperprobe bleibt mit dem grössten Set schnell genug zum Mitlesen", () => {
  const cards = Array.from({ length: 500 }, (_, i) => card("Begriff" + String.fromCharCode(97 + i % 26) + "wort" + i.toString(36), `Erklärung nummer${i} mit mehreren unterschiedlichen Wörtern aus Kapitel${i % 20} und Beispiel${i % 50}`));
  const text = Array.from({ length: 1500 }, (_, i) => "wort" + (i * 7919 % 900).toString(36) + "x").join(" ");
  const start = performance.now();
  const listen = listener(cards);
  listen(text);
  const first = performance.now();
  listen(text + " neu");
  assert.ok(first - start < 3000, "Aufbau und erster Text: " + Math.round(first - start) + " ms");
  assert.ok(performance.now() - first < 300, "jeder weitere Buchstabe: " + Math.round(performance.now() - first) + " ms");
});

test("Plapperprobe: Zeit nach Grösse des Sets, Entwurf und Wörter", () => {
  assert.deepEqual([3, 20, 21, 60, 500].map(talkMinutes), [2, 2, 4, 6, 10]);
  assert.deepEqual(tokens("1'000 Franken, 7,7 % und fünf Tage"), ["1000", "franken", "7.7", "und", "5", "tage"]);
  assert.ok(isTalkDraft({ text: "Hallo", used: 0 }));
  assert.ok(![null, {}, { text: " ", used: 1 }, { text: "a", used: "1" }].some(isTalkDraft));
});

test("Plapperprobe lässt bei kurzen Mengen die Einheit allein nicht gelten", () => {
  const cards = [card("Verjährung", "10 Jahre"), card("Rabatt", "7,5 Prozent")];
  assert.equal(hear(cards, "Die Verjährung ist drei Jahre.").Verjährung, "term");
  assert.equal(hear(cards, "Die Verjährung ist zehn Jahre.").Verjährung, "said");
  assert.equal(hear(cards, "Der Rabatt beträgt 7 Prozent.").Rabatt, "term");
  assert.equal(hear(cards, "Der Rabatt beträgt 7.5 Prozent.").Rabatt, "said");
});

test("Plapperprobe erkennt auch eine fehlende Verneinung und respektiert positive Varianten", () => {
  const rule = card("Rücktritt", "ohne Grund nicht erlaubt");
  const sentence = "Rücktritt ist ohne Grund erlaubt";
  assert.deepEqual(listener([rule])(sentence).get(rule.id), { verdict: "unsure", quote: sentence });
  assert.equal(hear([rule], "Rücktritt ist ohne Grund nicht erlaubt").Rücktritt, "said");
  assert.equal(hear([{ ...rule, backAliases: ["ohne Grund verboten"] }], "Rücktritt ist ohne Grund verboten").Rücktritt, "said");
});
