import type { Action, CardInput, Deck, Direction, Filter, Workspace } from "../../lib/learning";
import type { FriendSummary, SocialAction } from "../../lib/social";

export type Draft = { id: string; title: string; cards: CardInput[]; created: number };
export type Data = {
  workspace: Workspace; drafts: Draft[]; revision: number;
  confirmed?: Record<string, number>;
  published?: Record<string, string>; push?: { enabled: boolean; morning: string; evening: string };
  pushKey?: string | null;
  /** Bytes used and allowed for this account, from the last full load. */
  storage?: { used: number; limit: number };
  friends?: FriendSummary[];
  profile?: { name: string; picture: string | null; custom: boolean };
};
export type EditCard = CardInput & { id?: string; row: string };
export type Editor = { title: string; cards: EditCard[]; deckId?: string; draftId?: string; base?: string; examDate?: string; subject?: string };
export type Extra = { type: "share"; deckId: string; cardIds: string[] } | { type: "discard"; draftId: string } | { type: "revoke"; token: string }
  | { type: "profile"; name?: string; picture?: string | null } | SocialAction;
export type View = "home" | "sets" | "focus" | "deck" | "editor" | "import" | "cards" | "study" | "chat" | "settings" | "duel" | "profile" | "profile-edit" | "stats" | "match" | "exam";
export type DuelData = { title: string; ownerName: string; questions: { prompt: string; options: string[]; answer: string }[]; results: { name: string; correct: number; ms: number }[]; place: number | null; played?: boolean };
export type MutateResult = Data & { error?: string; retryable?: boolean; token?: string; deckId?: string; imports?: number; duel?: DuelData };
export type MutateOptions = {
  /** Queue explicit server operations behind earlier operations instead of dropping them. */
  queue?: boolean;
  /** The caller shows its own message on failure. */
  silent?: boolean;
  /** Checked right before sending; true skips the request and counts as success. */
  skip?: () => boolean;
  /** Local learning actions succeed after durable storage; other actions wait for the server. Status 0 means no connection. */
  onDone?: (ok: boolean, status: number) => void;
};
export type Mutate = (action: Action | Extra, options?: MutateOptions) => Promise<MutateResult | null>;
/** `change` gets the newest set and returns its new cards, or null when they no longer fit together. */
export type EditCards = (deckId: string, change: (deck: Deck) => (CardInput & { id?: string })[] | null) => Promise<"saved" | "changed" | "failed">;
export type CardsStart = { key: string; order: string[]; index: number; flipped: boolean; filter: Filter; pass: Record<string, boolean> };
export type PassSnapshot = { order: string[]; index: number; pass: Record<string, boolean>; done: boolean };
export type LastActivity =
  | { mode: "cards"; deckId: string; cardId: string; order: string[]; direction: Direction; flipped: boolean }
  | { mode: "study"; sessionId: string };

export const row = (card: CardInput & { id?: string } = { front: "", back: "" }): EditCard => ({ ...card, row: crypto.randomUUID() });
export const freshEditor = (): Editor => ({ title: "", cards: [row(), row()] });
export const dateFormat = new Intl.DateTimeFormat("de-CH", { dateStyle: "medium", timeStyle: "short" });
export const plural = (count: number, one: string, many: string) => count + " " + (count === 1 ? one : many);
