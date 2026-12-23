"use client";

import { parseStored, readStored, writeStored } from "./storage";

/** The last Plapperprobe lives on this device only; it is a look at what is missing, not learning progress. */
export type TalkScore = { said: number; total: number };
const key = (deckId: string) => "kalo-talk-score:" + deckId;

export const lastTalk = (deckId: string) => parseStored(readStored(key(deckId)), (value): value is TalkScore => {
  const score = value as Partial<TalkScore> | null;
  return Boolean(score && Number.isInteger(score.said) && Number.isInteger(score.total) && score.total! > 0);
});

export function saveTalk(deckId: string, score: TalkScore) {
  writeStored(key(deckId), JSON.stringify(score));
}
