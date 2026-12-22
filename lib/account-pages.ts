import type { Session, Workspace } from "./learning.ts";
import type { Account } from "./service.ts";

/**
 * The database takes 2 MB per row. A small account is one row, as it always was. A large one is split: every set with
 * the learning state of its cards, every draft and the paused rounds get rows of their own ("page:<owner>:<id>"), and
 * the account row only lists them. A page is never changed, only replaced under a new id. So a reader sees either the
 * old or the new list, and a swipe writes one set instead of the whole library.
 */
export type Page = { kind: "deck" | "draft" | "paused"; id: string; slices: number; bytes: number; hash: string };
/** Text of a page; `page` is set once it is stored. */
type Piece = { kind: Page["kind"]; text: string };
type Bundle = Pick<Workspace, "reviews" | "progress" | "mistakes"> & { deck: Workspace["decks"][number]; passes: NonNullable<Workspace["passes"]> };
type Drafts = Account["drafts"];

/** Even with three bytes per letter a slice stays below 2 MB. */
const SLICE = 600_000;
export const pagePrefix = (owner: string) => "page:" + owner + ":";
export const pageKeys = (owner: string, page: Page) => Array.from({ length: page.slices }, (_, i) => pagePrefix(owner) + page.id + (i ? "." + i : ""));
export function slicesOf(text: string) {
  const parts: string[] = [];
  let start = 0;
  do {
    let end = Math.min(start + SLICE, text.length);
    // D1 encodes each row separately. A split surrogate pair would turn into two replacement characters.
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end--;
    parts.push(text.slice(start, end));
    start = end;
  } while (start < text.length);
  return parts;
}

export async function hashOf(text: string) {
  const bytes = new TextEncoder().encode(text);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return { bytes: bytes.length, hash: Array.from(digest.subarray(0, 16), byte => byte.toString(16).padStart(2, "0")).join("") };
}

/** Takes an account apart. Whatever belongs to no set stays in the account row, so nothing can get lost. */
export function split(data: Omit<Account, "revision">): { main: Record<string, unknown>; pieces: () => Generator<Piece> } {
  const { drafts, workspace, ...account } = data;
  const { decks, reviews, progress, mistakes, passes, pausedSessions, ...rest } = workspace;
  const bundles = decks.map((deck): Bundle => ({ deck, reviews: {}, progress: {}, mistakes: {}, passes: {} }));
  const byDeck = new Map(bundles.map(bundle => [bundle.deck.id, bundle]));
  const byCard = new Map(bundles.flatMap(bundle => bundle.deck.cards.map(card => [card.id, bundle] as const)));
  const left: Pick<Bundle, "reviews" | "progress" | "mistakes" | "passes"> = { reviews: {}, progress: {}, mistakes: {}, passes: {} };
  const idOf = (key: string) => key.slice(0, key.lastIndexOf(":"));
  for (const key in reviews) (byCard.get(idOf(key)) ?? left).reviews[key] = reviews[key];
  for (const key in progress) (byCard.get(idOf(key)) ?? left).progress[key] = progress[key];
  for (const key in mistakes) (byDeck.get(idOf(key)) ?? left).mistakes[key] = mistakes[key];
  for (const key in passes) (byDeck.get(idOf(key)) ?? left).passes[key] = passes[key];
  return {
    main: { ...account, drafts: [], workspace: { ...rest, decks: [], reviews: left.reviews, progress: left.progress, mistakes: left.mistakes, ...(passes && { passes: left.passes }) } },
    // One text at a time: the whole library as text would need several times its size in memory.
    *pieces() {
      for (const bundle of bundles) yield { kind: "deck", text: JSON.stringify(bundle) };
      for (const draft of drafts) yield { kind: "draft", text: JSON.stringify(draft) };
      if (pausedSessions) yield { kind: "paused", text: JSON.stringify(pausedSessions) };
    },
  };
}

/** Puts an account together again, page by page. */
export function join(main: Omit<Account, "revision">) {
  const workspace = main.workspace;
  const drafts: Drafts = [];
  return {
    add(kind: Page["kind"], text: string) {
      const value = JSON.parse(text);
      if (kind === "draft") drafts.push(value as Drafts[number]);
      else if (kind === "paused") workspace.pausedSessions = value as Session[];
      else {
        const bundle = value as Bundle;
        workspace.decks.push(bundle.deck);
        Object.assign(workspace.reviews, bundle.reviews);
        Object.assign(workspace.progress, bundle.progress);
        Object.assign(workspace.mistakes, bundle.mistakes);
        if (workspace.passes) Object.assign(workspace.passes, bundle.passes);
      }
    },
    done: () => ({ ...main, drafts }),
  };
}
