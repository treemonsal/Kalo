/** Milestones in the profile. They follow from the learning state; the best values stay, so a badge is never lost. */
import { apply, dayOf, type Action, type Shuffle, type Workspace } from "./learning.ts";
import { goalOf, sitting, streak, streakOf } from "./progress.ts";

export const BADGES = { cards: [10, 50, 100, 250, 500], streak: [3, 7, 14, 30, 100] } as const;
export type BadgeKind = keyof typeof BADGES;
export type Badge = { kind: BadgeKind; at: number; earned: boolean };

export const badgeKey = (badge: Pick<Badge, "kind" | "at">) => badge.kind + badge.at;

/** The highest number of cards that sat at once and the longest streak so far. */
export function records(state: Workspace, now: number): NonNullable<Workspace["records"]> {
  return {
    cards: Math.max(state.records?.cards ?? 0, state.decks.reduce((sum, deck) => sum + sitting(state, deck), 0)),
    streak: Math.max(state.records?.streak ?? 0, streak(state, now).days),
    ...(state.records?.dates && { dates: state.records.dates }),
  };
}

/** Applies an action and keeps the best values. Device and server both use this, so their states stay identical. */
export function applyTracked(state: Workspace, action: Action, now: number, order?: Shuffle): Workspace {
  const next = apply(state, action, now, order);
  // The state before counts too: the first tracked action of an older account may delete or reset cards.
  const before = records(state, now);
  const best = records({ ...next, records: before }, now);
  if (action.type === "restore" && next.records) {
    best.cards = Math.max(best.cards, next.records.cards);
    best.streak = Math.max(best.streak, next.records.streak);
    if (next.records.dates) {
      const dates = best.dates = { ...best.dates };
      for (const [key, day] of Object.entries(next.records.dates)) {
        if (!dates[key] || day < dates[key]) dates[key] = day;
      }
    }
  }
  const fresh = (Object.keys(BADGES) as BadgeKind[]).flatMap(kind => BADGES[kind].filter(at => before[kind] < at && best[kind] >= at).map(at => [badgeKey({ kind, at }), dayOf(now)]));
  // A restored backup brings its badges along; they were not earned today.
  if (fresh.length && action.type !== "restore") best.dates = { ...best.dates, ...Object.fromEntries(fresh) };
  return { ...next, records: best };
}

export function badges(state: Workspace, now: number): Badge[] {
  const best = records(state, now);
  return (Object.keys(BADGES) as BadgeKind[]).flatMap(kind => BADGES[kind].map(at => ({ kind, at, earned: best[kind] >= at })));
}

/** When a badge was earned. Streaks from before the days were kept still follow from the history; the cards of back then do not. */
export function badgeDay(state: Workspace, badge: Pick<Badge, "kind" | "at">): string | null {
  const kept = state.records?.dates?.[badgeKey(badge)];
  if (kept || badge.kind === "cards") return kept ?? null;
  const goal = goalOf(state), days = state.stats?.days ?? {};
  const reached = (key: string) => (days[key]?.points ?? 0) >= goal;
  return Object.keys(days).filter(reached).sort().find(key => streakOf(reached, Date.parse(key + "T12:00:00Z")).days >= badge.at) ?? null;
}

/** The badge earned between two states, if any. */
export function newBadge(before: Workspace, after: Workspace, now: number) {
  const old = badges(before, now);
  return badges(after, now).findLast((badge, i) => badge.earned && !old[i].earned);
}

export const badgeText = (badge: Pick<Badge, "kind" | "at">) => badge.at + (badge.kind === "cards" ? " Karten sitzen" : " Tage Streak");
