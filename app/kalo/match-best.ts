"use client";

import { readStored, writeStored } from "./storage";

/** Zuordnen best times live on this device only; they are a game score, not learning progress. */
const key = (deckId: string) => "kalo-match-best:" + deckId;

export function bestTime(deckId: string) {
  const value = Number(readStored(key(deckId)));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function saveBestTime(deckId: string, ms: number) {
  writeStored(key(deckId), String(ms));
}
