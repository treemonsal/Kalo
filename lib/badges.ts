/** Milestones in the profile. They follow from the learning state; the best values stay, so a badge is never lost. */
import { apply, type Action, type Shuffle, type Workspace } from "./learning.ts";
import { sitting, streak } from "./progress.ts";

export const BADGES = { cards: [10, 50, 100, 250, 500], streak: [3, 7, 14, 30, 100] } as const;
export type BadgeKind = keyof typeof BADGES;
export type Badge = { kind: BadgeKind; at: number; earned: boolean };

/** The highest number of cards that sat at once and the longest streak so far. */
export function records(state: Workspace, now: number) {
  return {
    cards: Math.max(state.records?.cards ?? 0, state.decks.reduce((sum, deck) => sum + sitting(state, deck), 0)),
    streak: Math.max(state.records?.streak ?? 0, streak(state, now).days),
  };
}

/** Applies an action and keeps the best values. Device and server both use this, so their states stay identical. */
export function applyTracked(state: Workspace, action: Action, now: number, order?: Shuffle): Workspace {
  const next = apply(state, action, now, order);
  // The state before counts too: the first tracked action of an older account may delete or reset cards.
  return { ...next, records: records({ ...next, records: records(state, now) }, now) };
}

export function badges(state: Workspace, now: number): Badge[] {
  const best = records(state, now);
  return (Object.keys(BADGES) as BadgeKind[]).flatMap(kind => BADGES[kind].map(at => ({ kind, at, earned: best[kind] >= at })));
}

/** The badge earned between two states, if any. */
export function newBadge(before: Workspace, after: Workspace, now: number) {
  const old = badges(before, now);
  return badges(after, now).findLast((badge, i) => badge.earned && !old[i].earned);
}

export const badgeText = (badge: Pick<Badge, "kind" | "at">) => badge.at + (badge.kind === "cards" ? " Karten sitzen" : " Tage Serie");
