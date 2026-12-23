/**
 * «Plapperprobe»: which cards of a set came up in a free talk, shared by the view and the tests. Everything stays on the
 * device and is compared word by word. It hears whether a card came up, never whether the sentence around it was true.
 */
import type { Card } from "./learning.ts";
import { canon, forms, slips } from "./spelling.ts";

export const TALK_MIN_CARDS = 3;
/** Two minutes are enough for about twenty cards. A bigger set gets more time, but nobody talks longer than ten minutes. */
export const talkMinutes = (cards: number) => Math.min(10, Math.max(1, Math.ceil(cards / 20)) * 2);

/** «term»: only the front came up. «answer»: only the back. */
export type Verdict = "said" | "term" | "answer" | "missing";
export type TalkDraft = { text: string; used: number };
export function isTalkDraft(value: unknown): value is TalkDraft {
  const draft = value as Partial<TalkDraft> | null;
  return Boolean(draft && typeof draft.text === "string" && draft.text.trim() && typeof draft.used === "number" && draft.used >= 0);
}

/** One spelling for ä, ae and a, so that neither the keyboard nor the dictation decides. */
const fold = (word: string) => word.replace(/ß/g, "ss").replace(/[äæ]|ae/g, "a").replace(/[öœø]|oe/g, "o").replace(/ü|ue/g, "u").normalize("NFD").replace(/\p{M}/gu, "");
const list = (words: string) => words.split(" ").map(fold);

/** Dictation writes small numbers as words, a card mostly as figures. */
const FIGURES = new Map([
  "null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf", "zero _ two three four five six seven eight nine ten eleven twelve",
  "zéro _ deux trois quatre cinq six sept huit neuf dix onze douze",
].flatMap(row => list(row).map((word, number) => [word, String(number)] as const)).filter(([word]) => word !== "_"));

/** Words that stand in every sentence and therefore say nothing about a card. */
const FILLER = new Set(list([
  "der die das den dem des ein eine einen einem einer eines und oder aber auch als am an auf aus bei beim bis durch für gegen im in ins ist sind war waren wird werden wurde wurden worden hat haben hatte hatten sein seine seinen seiner ihr ihre ihren ihrer es er sie wir ich du man mich dich sich mir dir uns euch mit nach nicht kein keine keinen noch nur schon ob ohne sehr so um unter über vom von vor was wenn weil wer wie wo zu zum zur zwischen etwas jemand jemanden jemandem kann können soll sollen muss müssen darf dürfen will wollen mag dass welche welcher welches welchen dieser diese dieses diesen alle allem allen jeder jede jedes jeden etc usw bzw zb dann da dort hier also eben halt ja nein mal mehr viel viele heisst nennt",
  "the a an to of on at for and or but is are was were be been being with by from as it its this that these those which who whom whose what when where how not no do does did has have had would could should may might must than then so if into about your you they them their he she his her we our my me someone something sb sth",
  "le la les l une des de d et ou mais est sont était être ont avoir avec par pour dans sur sous en au aux ce cet cette ces qui que quoi dont où se s ne pas plus il elle on nous vous ils elles je tu son sa ses leur leurs qu n c j m t y",
].join(" ")));

const TOKEN = /\d+(?:[.,:]\d+)*(?!\p{L})|[\p{L}\p{M}\p{N}]+/gu;
/** The words of a text in their order, folded and with small numbers as figures. */
export function tokens(text: string) {
  return (canon(text).match(TOKEN) ?? []).map(word => { const plain = fold(word.replace(/,/g, ".")); return FIGURES.get(plain) ?? plain; });
}
const letters = (word: string) => /^\p{L}+$/u.test(word);

/** Endings of the same word: Konto, Kontos, Konten; linke, links. The second row also joins its relatives: Zahlung, zahlen, zahlt; rechtsfähig, Rechtsfähigkeit. */
const INFLECTED = new Set(["", "e", "en", "n", "s", "es", "em", "ens", "a", "o", "um", "us"]);
const DERIVED = new Set([...INFLECTED, "er", "ern", "ers", "ung", "ungen", "t", "te", "ten", "st", "et", "ed", "ing", "ig", "lich", "keit", "heit", "igkeit"]);
const SHORT = new Set(["", "e", "en", "es", "s"]);
function sameWord(a: string, b: string, endings: Set<string>) {
  if (a === b) return true;
  let stem = 0;
  while (stem < a.length && a[stem] === b[stem]) stem++;
  for (; stem >= 3; stem--) {
    const allowed = stem === 3 ? SHORT : endings;
    if (allowed.has(a.slice(stem)) && allowed.has(b.slice(stem))) return true;
  }
  return false;
}

/** These turn a word into another one: a Verkäufer is no Käufer, and Vorsteuer is not the tax itself. */
const PREFIXES = new Set(list("ver ent zer miss aus ein auf vor nach über unter gegen nicht non anti mit"));
/** «Fremdkapital» also says «Kapital» and «Fremd-». */
function inCompound(said: string, word: string) {
  if (word.length < 5 || said.length < word.length + 3) return false;
  if (said.startsWith(word)) return true;
  for (let size = word.length + 3; size >= Math.max(5, word.length - 2); size--) {
    const start = said.length - size;
    if (start >= 3 && !PREFIXES.has(said.slice(0, start)) && sameWord(said.slice(start), word, INFLECTED)) return true;
  }
  return false;
}

/** Words that say something about the card. A card such as «Soll» or «Haben» has none: then its words count only next to the other side. */
function content(text: string) {
  const all = [...new Set(tokens(text))];
  const telling = all.filter(word => !FILLER.has(word) && (word.length > 1 || /\d/.test(word)));
  return telling.length ? { words: telling, common: false } : { words: all, common: true };
}

type Phrase = { words: number[]; weights: number[]; total: number; rarest: number; common: boolean };
/** Half of a short answer has to come up, less of a long one: nobody repeats three sentences word for word. */
const needed = (words: number) => Math.max(0.3, 0.5 - Math.max(0, words - 4) * 0.025);
/** Term and answer belong together when they fall within about fifteen seconds. */
const SPAN = 40;

/** Learns the words of the cards once. The function it returns says for a talk which cards came up; it is cheap enough for every letter typed. */
export function listener(cards: Card[]) {
  const ids = new Map<string, number>(), vocabulary: string[] = [], usedBy: Set<number>[] = [];
  const read = (texts: string[], owner: number) => [...new Set(texts.flatMap(text => [...forms(text)]))].flatMap(text => {
    const { words, common } = content(text);
    return words.length ? [{ common, words: words.map(word => {
      let id = ids.get(word);
      if (id === undefined) { id = vocabulary.push(word) - 1; ids.set(word, id); usedBy.push(new Set()); }
      usedBy[id].add(owner);
      return id;
    }) }] : [];
  });
  const raw = cards.map((card, owner) => ({ card, front: read([card.front, ...card.frontAliases], owner), back: read([card.back, ...card.backAliases], owner) }));

  // Endings only differ after the third letter, so words that start differently never have to be compared.
  const near = new Map<string, number[]>();
  vocabulary.forEach((word, id) => { const key = word.slice(0, 3); near.set(key, [...near.get(key) ?? [], id]); });
  const relatives = (word: string, endings: Set<string>) => (near.get(word.slice(0, 3)) ?? []).filter(id => sameWord(word, vocabulary[id], endings));
  /** A word that many cards share, such as «Konto», proves little about one of them. */
  const weight = vocabulary.map(word => 1 / new Set(relatives(word, INFLECTED).flatMap(id => [...usedBy[id]])).size);
  const phrase = ({ words, common }: { words: number[]; common: boolean }): Phrase => {
    const weights = words.map(id => weight[id]);
    return { words, weights, common, total: weights.reduce((sum, value) => sum + value, 0), rarest: Math.max(...weights) };
  };
  const known = raw.map(({ card, front, back }) => {
    const sides = { front: front.map(phrase), back: back.map(phrase) };
    return { card, ...sides, words: [...new Set([...sides.front, ...sides.back].flatMap(item => item.words))],
      span: SPAN + 2 * Math.max(0, ...[...sides.front, ...sides.back].map(item => item.words.length)),
      // A question is not repeated in a talk: one word of it next to the answer is enough.
      question: /\?\s*$/.test(card.front) || sides.front.every(item => item.words.length >= 5) };
  });

  const single = new Map<string, number[]>(), joined = new Map<string, number[]>();
  /** The words of the cards that one spoken word stands for. */
  function hears(said: string) {
    const exact = ids.get(said);
    if (FILLER.has(said) || !letters(said)) return exact === undefined ? [] : [exact];
    const found = new Set(relatives(said, exact === undefined ? DERIVED : INFLECTED));
    vocabulary.forEach((word, id) => { if (inCompound(said, word)) found.add(id); });
    // A slip or a misheard letter, but never when the word stands on a card by itself.
    if (!found.size && said.length >= 6) vocabulary.forEach((word, id) => { if (word.length >= 6 && slips(said, word) <= 1) found.add(id); });
    return [...found];
  }
  const remember = (cache: Map<string, number[]>, key: string, find: (key: string) => number[]) => {
    let ids = cache.get(key);
    if (!ids) cache.set(key, ids = find(key));
    return ids;
  };

  return (text: string): Map<string, Verdict> => {
    const said = tokens(text), places = new Map<number, number[]>();
    const note = (id: number, at: number) => { const all = places.get(id); if (!all) places.set(id, [at]); else if (all.at(-1) !== at) all.push(at); };
    said.forEach((word, at) => {
      for (const id of remember(single, word, hears)) note(id, at);
      // Dictation likes to cut a long word in two: «Erfolgs Rechnung».
      const next = said[at + 1];
      if (next && word.length > 1 && next.length > 2 && letters(word + next)) for (const id of remember(joined, word + next, pair => relatives(pair, INFLECTED))) note(id, at);
    });
    const within = (id: number, from: number, to: number) => Boolean(places.get(id)?.some(at => at >= from && at <= to));
    const covered = (side: Phrase[], from: number, to: number) => side.some(item => {
      let sum = 0, rare = false;
      item.words.forEach((id, i) => { if (within(id, from, to)) { sum += item.weights[i]; rare ||= item.weights[i] === item.rarest; } });
      const over = sum / item.total - needed(item.words.length);
      // Exactly half only counts with the word that sets this card apart: «Seite eines Kontos» alone is not «rechte Seite eines Kontos».
      return over > 1e-9 || over > -1e-9 && rare;
    });
    const telling = (side: Phrase[]) => side.some(item => !item.common);

    return new Map(known.map(({ card, front, back, words, span, question }) => {
      let term = false, answer = false;
      for (const from of [...new Set(words.flatMap(id => places.get(id) ?? []))].sort((a, b) => a - b)) {
        const to = from + span, first = covered(front, from, to), second = covered(back, from, to);
        // A side of nothing but signs, such as «√» or «→», cannot be heard. Then the other one decides.
        const asked = first || !front.length || question && telling(back) && front.some(item => item.words.some(id => within(id, from, to)));
        if (asked && (second || !back.length)) return [card.id, "said"];
        term ||= first && telling(front);
        answer ||= second && telling(back);
      }
      return [card.id, term ? "term" : answer ? "answer" : "missing"];
    }));
  };
}
