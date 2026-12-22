"use client";

import { readStored, writeStored } from "./storage";

/** The last mock exam grade lives on this device only. The answers themselves count as learning progress. */
const key = (deckId: string) => "kalo-exam-grade:" + deckId;

export function lastGrade(deckId: string) {
  const value = Number(readStored(key(deckId)));
  return value >= 1 && value <= 6 ? value : null;
}

export function saveGrade(deckId: string, grade: number) {
  writeStored(key(deckId), String(grade));
}
