import type { FocusState } from "./focus.ts";

/** What Kalo, the mascot, is doing. The drawings live in app/kalo/mascot.tsx. */
export const SCENES = ["idle", "wave", "read", "music", "sleep", "cheer", "think", "coffee", "write", "search", "flame", "juggle", "rain"] as const;
export type Scene = typeof SCENES[number];

/** How far Kalo has grown today: a bud, a leaf, a second leaf, and in bloom once the day's goal is reached. */
export type Growth = 0 | 1 | 2 | 3;
export function growthOf(points: number, goal: number): Growth {
  if (points >= goal) return 3;
  return points <= 0 ? 0 : points * 2 < goal ? 1 : 2;
}

/** On Home the scene says something about today: asleep at night, music once the goal is reached, a book while cards are due. */
export function homeScene({ hour, sets, reached, atRisk, due }: { hour: number; sets: number; reached: boolean; atRisk: boolean; due: number }): Scene {
  if (!sets) return "wave";
  if (hour >= 23 || hour < 5) return "sleep";
  if (reached) return "music";
  if (atRisk && hour >= 18) return "flame";
  if (hour < 10) return "coffee";
  return due > 0 ? "read" : "idle";
}

/** A tap lets Kalo do something else, always in the same order, so every scene can be found. */
export function nextScene(scene: Scene): Scene {
  return SCENES[(SCENES.indexOf(scene) + 1) % SCENES.length];
}

const working: Scene[] = ["read", "write", "think", "coffee", "read", "juggle"];
const resting: Scene[] = ["coffee", "juggle", "sleep", "wave"];
/** During a focus phase Kalo works along and changes the activity now and then; headphones go with the music, and in the rain his leaf is the umbrella. */
export function focusScene(state: FocusState, left: number, sound: "off" | "rain" | "music"): Scene {
  if (state.end === null) return left < state.minutes * 60_000 ? "think" : "idle";
  const step = Math.floor(left / 40_000);
  if (state.phase === "break") return resting[step % resting.length];
  return sound !== "off" && step % 2 === 0 ? sound : working[step % working.length];
}
