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
  const texts = new Set<string>();
  const picked: Card[] = [];
  // Tiles are small: long texts only join when there are not enough short ones.
  const short = (card: Card) => card.front.length <= 70 && card.back.length <= 70;
  const pool = [...shuffle(cards.filter(short)), ...shuffle(cards.filter(card => !short(card)))];
  for (const card of pool) {
    const front = card.front.trim().toLocaleLowerCase("de-CH"), back = card.back.trim().toLocaleLowerCase("de-CH");
    if (!front || !back || front === back || texts.has(front) || texts.has(back)) continue;
    texts.add(front); texts.add(back);
    picked.push(card);
    if (picked.length === count) break;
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

