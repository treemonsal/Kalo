import type { Card, Deck, Workspace } from "./learning.ts";
import { examIn, recentDecks, sitting } from "./progress.ts";

export const SET_ORDERS = ["recent", "title", "exam", "open"] as const;
export type SetOrder = typeof SET_ORDERS[number];

const contains = (texts: (string | undefined | null)[], search: string) => {
  const query = search.trim().toLocaleLowerCase("de-CH");
  return !query || texts.some(text => text?.toLocaleLowerCase("de-CH").includes(query));
};
/** The search inside a set looks at everything that is written on the card. */
export const matchesCard = (card: Card, search: string) => contains([card.front, card.back, card.examples], search);

/** The sets of the Sets tab: search looks at titles, subjects and both sides of every card. */
export function filterSets(state: Workspace, { search, subject, order }: { search: string; subject: string | null; order: SetOrder }, now: number): Deck[] {
  const found = state.decks.filter(deck => (!subject || deck.subject === subject)
    && contains([deck.title, deck.subject, ...deck.cards.flatMap(card => [card.front, card.back])], search));
  if (order === "title") return found.sort((a, b) => a.title.localeCompare(b.title, "de-CH", { numeric: true }));
  const recent = recentDecks(state, found.length, found);
  // Sets without an upcoming exam come last; equal sets keep the order of use.
  if (order === "exam") return recent.sort((a, b) => (examIn(a, now) ?? 1e6) - (examIn(b, now) ?? 1e6));
  if (order === "open") return recent.sort((a, b) => sitting(state, a) / Math.max(1, a.cards.length) - sitting(state, b) / Math.max(1, b.cards.length));
  return recent;
}
