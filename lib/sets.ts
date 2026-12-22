import type { Deck, Workspace } from "./learning.ts";
import { examIn, recentDecks, sitting } from "./progress.ts";

export const SET_ORDERS = ["recent", "title", "exam", "open"] as const;
export type SetOrder = typeof SET_ORDERS[number];

/** The sets of the Sets tab: search looks at titles, subjects and both sides of every card. */
export function filterSets(state: Workspace, { search, subject, order }: { search: string; subject: string | null; order: SetOrder }, now: number): Deck[] {
  const query = search.trim().toLocaleLowerCase("de-CH");
  const found = state.decks.filter(deck => (!subject || deck.subject === subject) && (!query
    || [deck.title, deck.subject ?? "", ...deck.cards.flatMap(card => [card.front, card.back])].some(value => value.toLocaleLowerCase("de-CH").includes(query))));
  if (order === "title") return found.sort((a, b) => a.title.localeCompare(b.title, "de-CH", { numeric: true }));
  const recent = recentDecks(state, found.length, found);
  // Sets without an upcoming exam come last; equal sets keep the order of use.
  if (order === "exam") return recent.sort((a, b) => (examIn(a, now) ?? 1e6) - (examIn(b, now) ?? 1e6));
  if (order === "open") return recent.sort((a, b) => sitting(state, a) / Math.max(1, a.cards.length) - sitting(state, b) / Math.max(1, b.cards.length));
  return recent;
}
