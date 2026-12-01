/** «Zuordnen»: pure game rules, shared by the view and the tests. */
import { shuffle, type Card } from "./learning.ts";

/** Six pairs fill a phone screen in a 3 by 4 grid and take well under a minute. */
export const MATCH_PAIRS = 6;
export const PENALTY_MS = 1000;
export type Tile = { key: string; cardId: string; text: string };

/** «23,4 s»: tenths are enough to feel progress between rounds. */
export const seconds = (ms: number) => (Math.floor(ms / 100) / 10).toLocaleString("de-CH", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " s";

/** Picks pairs whose two sides are unique, so every tile has exactly one partner. */
export function pickPairs(cards: Card[], count = MATCH_PAIRS): Card[] {
  if (count <= 0) return [];
  // Tiles are small: long texts only join when there are not enough short ones.
  const short = (card: Card) => card.front.length <= 70 && card.back.length <= 70;
  const normal = (text: string) => text.normalize("NFC").trim().toLocaleLowerCase("de-CH").replace(/\s+/g, " ");
  const pool = [...shuffle(cards.filter(short)), ...shuffle(cards.filter(card => !short(card)))]
    .map(card => ({ card, front: normal(card.front), back: normal(card.back) }))
    .filter(item => item.front && item.back && item.front !== item.back);
  const collect = (seed: typeof pool) => {
    const picked = [...seed];
    const texts = new Set(seed.flatMap(item => [item.front, item.back]));
    for (const item of pool) {
      if (picked.length >= count) break;
      if (texts.has(item.front) || texts.has(item.back)) continue;
      texts.add(item.front); texts.add(item.back); picked.push(item);
    }
    return picked.map(item => item.card);
  };
  const picked = collect([]);
  if (picked.length >= 2 || count === 1) return picked;
  // A greedy first pair can block two compatible pairs (A–B, A–C, B–D).
  // Find a playable seed before giving up. Normalisation above keeps this bounded scan cheap.
  for (let i = 0; i < pool.length; i++) {
    const a = pool[i];
    const b = pool.slice(i + 1).find(b => a.front !== b.front && a.front !== b.back && a.back !== b.front && a.back !== b.back);
    if (b) return collect([a, b]);
  }
  return picked;
}

export function tilesFor(cards: Card[]): Tile[] {
  return shuffle(cards.flatMap(card => [
    { key: card.id + ":f", cardId: card.id, text: card.front },
    { key: card.id + ":b", cardId: card.id, text: card.back },
  ]));
}

/** Short texts get large type; long ones shrink, so a tile never needs to scroll. */
export function tileSize(text: string) {
  const length = text.trim().length;
  // A long single word must fit a narrow tile without being split mid-word.
  const longest = Math.max(...text.split(/\s+/).map(word => word.length));
  const byLength = length <= 14 ? 0 : length <= 40 ? 1 : length <= 90 ? 2 : 3;
  const byWord = longest >= 13 ? 2 : longest >= 10 ? 1 : 0;
  return (["l", "m", "s", "xs"] as const)[Math.max(byLength, byWord)];
}

