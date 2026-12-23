import type { FocusState } from "./focus.ts";

/** What Kalo, the mascot, is doing. The drawings live in app/kalo/mascot.tsx. */
export const SCENES = ["idle", "wave", "read", "music", "sleep", "cheer", "think", "coffee", "write", "search", "flame", "juggle", "rain", "talk"] as const;
/** Moods that need a reason: they show up when a round is left, a grade is low or nobody came by for days, never by chance. */
export const MOODS = ["sad", "plead", "gloom"] as const;
export type Scene = typeof SCENES[number] | typeof MOODS[number];

/** How far Kalo has grown today: a bud, a leaf, a second leaf, and in bloom once the day's goal is reached. */
export type Growth = 0 | 1 | 2 | 3;
export function growthOf(points: number, goal: number): Growth {
  if (points >= goal) return 3;
  return points <= 0 ? 0 : points * 2 < goal ? 1 : 2;
}

/** After this many days without a card Kalo is sad on Home. One card is enough to cheer him up again. */
export const MISSED_DAYS = 3;
/** On Home the scene says something about today: asleep at night, music once the goal is reached, a book while cards are due. */
export function homeScene({ hour, sets, reached, atRisk, due, away = 0 }: { hour: number; sets: number; reached: boolean; atRisk: boolean; due: number; away?: number }): Scene {
  if (!sets) return "wave";
  if (hour >= 23 || hour < 5) return "sleep";
  if (reached) return "music";
  if (away >= MISSED_DAYS) return "sad";
  if (atRisk && hour >= 18) return "flame";
  if (hour < 10) return "coffee";
  return due > 0 ? "read" : "idle";
}

/** A tap lets Kalo do something else, always in the same order, so every scene can be found. */
export function nextScene(scene: Scene): Scene {
  return SCENES[((SCENES as readonly Scene[]).indexOf(scene) + 1) % SCENES.length];
}

/** Leaving a round halfway makes him sad; with the end in sight he asks you to finish. */
export const leftScene = (left: number): Scene => left <= 3 ? "plead" : "sad";

const working: Scene[] = ["read", "write", "think", "coffee", "read", "juggle"];
const resting: Scene[] = ["coffee", "juggle", "sleep", "wave"];
/** During a focus phase Kalo works along and changes the activity now and then; headphones go with the music, and in the rain his leaf is the umbrella. */
export function focusScene(state: FocusState, left: number, sound: "off" | "rain" | "music"): Scene {
  if (state.end === null) return left < state.minutes * 60_000 && state.phase === "focus" ? "plead" : "idle";
  const step = Math.floor(left / 40_000);
  if (state.phase === "break") return resting[step % resting.length];
  return sound !== "off" && step % 2 === 0 ? sound : working[step % working.length];
}
