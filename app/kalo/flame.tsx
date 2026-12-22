"use client";

import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "./motion";

/** Four phases of the same outline: the tip leans, the small tongue licks, the belly breathes. Same commands in each, so they blend. */
const outer = [
  "M50 116C28 116 13 101 13 80C13 64 21 56 24 41C31 47 35 53 37 60C41 44 44 24 53 5C57 22 66 30 75 45C82 57 87 68 87 80C87 101 72 116 50 116Z",
  "M50 116C26.5 116 11.5 101 11.5 80C11.5 64 23 56 26 36C32 42 35 53 37 60C41 44 42 27 48 10C53 27 68 27 77 42C83 55.5 88.5 68 88.5 80C88.5 101 73.5 116 50 116Z",
  "M50 116C29 116 14 101 14 80C14 64 19 56 22 45C30 51 35 53 37 60C41 44 45.2 21.6 56 1C59.4 18 63 34 72 49C80.5 59 86 68 86 80C86 101 71 116 50 116Z",
  "M50 116C27 116 12 101 12 80C12 64 24 56 27 39C32.5 45 35 53 37 60C41 44 46.8 25.8 60 8C62.6 25 69 25 78 40C83.5 54.5 88 68 88 80C88 101 73 116 50 116Z",
];
const core = [
  "M50 112C39 112 31 104 31 93C31 80 44 74 50 58C55 73 69 80 69 93C69 104 61 112 50 112Z",
  "M50 112C37.5 112 29.5 104 29.5 93C29.5 80 45.6 77.5 54 65C57 76.5 70.5 80 70.5 93C70.5 104 62.5 112 50 112Z",
  "M50 112C40 112 32 104 32 93C32 80 42.4 71.5 46 53C53 70.5 68 80 68 93C68 104 60 112 50 112Z",
  "M50 112C38 112 30 104 30 93C30 80 44.8 75.5 52 61C56 74.5 70 80 70 93C70 104 62 112 50 112Z",
];
const stay = () => () => undefined;

/** Runs through the phases without a hard cut. The layers use different tempos, so the picture never visibly repeats. */
function Burning({ phases, seconds, fill, transform }: { phases: string[]; seconds: number; fill: string; transform?: string }) {
  const still = useSyncExternalStore(stay, prefersReducedMotion, () => true);
  const steps = phases.length;
  return <path d={phases[0]} className={fill} transform={transform}>
    {!still && <animate attributeName="d" dur={seconds + "s"} repeatCount="indefinite" calcMode="spline" values={[...phases, phases[0]].join(";")}
      keyTimes={phases.map((_, i) => i / steps).concat(1).join(";")} keySplines={phases.map(() => ".4 0 .6 1").join(";")} />}
  </path>;
}

/** A flame that really burns: its outline moves, it does not just blink. */
export function Flame({ size = 96 }: { size?: number }) {
  return <svg className="flame-live" viewBox="0 0 100 120" width={size} height={size * 1.2} aria-hidden="true" focusable="false">
    <circle className="flame-spark" cx="34" cy="40" r="2.6" /><circle className="flame-spark late" cx="70" cy="34" r="2" /><circle className="flame-spark last" cx="52" cy="22" r="2.2" />
    <g className="flame-body">
      <Burning phases={outer} seconds={1.5} fill="flame-outer" />
      <Burning phases={[outer[2], outer[1], outer[3], outer[0]]} seconds={1.15} fill="flame-middle" transform="translate(50 116) scale(.72 .7) translate(-50 -116)" />
      <Burning phases={core} seconds={.95} fill="flame-core" />
    </g>
  </svg>;
}
