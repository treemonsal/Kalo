"use client";

import type { ReactNode } from "react";
import type { Scene } from "../../lib/mascot";

/**
 * Kalo, the mascot: an index card with a dog-ear for an ear. Flat blocks on a 96 grid, no outlines, no gradients.
 * Every scene moves in a few held frames (step timing in styles/mascot.css) instead of gliding, and stands still
 * with reduced motion. Colours come from the app icon and the page.
 */
type Eyes = "open" | "closed" | "happy" | "down" | "up";
type Pose = { eyes: Eyes; left: [number, number]; right: [number, number]; sit?: boolean; behind?: ReactNode; front?: ReactNode; around?: ReactNode };

const note = (x: number, y: number, className: string) => <path className={className} d={`M${x + 4} ${y}h7v5h-4v8a3 3 0 0 1-3 3h-1a3 3 0 0 1 0-6h1z`} />;
const letterZ = (x: number, y: number, size: number, className: string) =>
  <path className={className} d={`M${x} ${y}h${size}v${size * .3}l${-size * .55} ${size * .4}h${size * .55}v${size * .3}h${-size}v${-size * .3}l${size * .55} ${-size * .4}h${-size * .55}z`} />;
const smallCard = (className: string) => <g className={className}><rect x="42" y="4" width="12" height="15" rx="2" className="k-prop" /><path d="M50 4h2a2 2 0 0 1 2 2v2h-2a2 2 0 0 1-2-2z" className="k-accent" /></g>;

/** Arms are given by their top left corner; the body spans x 20 to 76 and y 28 to 76. */
const poses: Record<Scene, Pose> = {
  idle: { eyes: "open", left: [11, 52], right: [75, 52] },
  wave: { eyes: "open", left: [11, 54], right: [76, 40] },
  read: { eyes: "down", left: [15, 64], right: [71, 64], front: <g>
    <path className="k-accent" d="M22 60h26v20H22zM48 60h26v20H48z" /><path className="k-page" d="M25 58h22v19H25zM49 58h22v19H49z" />
    <path className="k-lines" d="M29 63h14M29 68h14M29 73h9M53 63h14M53 68h14M53 73h9" /><path className="k-turn k-page-back" d="M48 58h23v19H48z" /></g> },
  music: { eyes: "happy", left: [11, 59], right: [75, 59],
    around: <><path className="k-band" d="M17 46V36a18 18 0 0 1 18-18h26a18 18 0 0 1 18 18v10" /><rect className="k-accent" x="11" y="41" width="11" height="17" rx="3" /><rect className="k-accent" x="74" y="41" width="11" height="17" rx="3" /></>,
    front: <>{note(86, 20, "k-prop k-float")}{note(-2, 16, "k-prop k-float k-late")}</> },
  sleep: { eyes: "closed", left: [13, 66], right: [73, 66], sit: true, front: <>{letterZ(78, 24, 7, "k-prop k-z")}{letterZ(86, 11, 10, "k-prop k-z k-late")}</> },
  cheer: { eyes: "happy", left: [11, 36], right: [75, 36], behind: <g className="k-confetti">
    <path className="k-accent" d="M10 14h5v5h-5zM82 20h5v5h-5z" /><path className="k-prop" d="M20 6h4v4h-4zM76 6h5v5h-5z" /><path className="k-green" d="M5 32h4v4H5zM88 38h4v4h-4zM46 4h5v5h-5z" /></g> },
  think: { eyes: "up", left: [11, 56], right: [58, 64], front: <><rect className="k-prop k-dot" x="78" y="26" width="5" height="5" rx="1" /><rect className="k-prop k-dot k-mid" x="84" y="16" width="6" height="6" rx="1" /><rect className="k-prop k-dot k-late" x="89" y="3" width="8" height="8" rx="1" /></> },
  coffee: { eyes: "open", left: [11, 54], right: [74, 57], front: <g className="k-sip" transform="translate(3 0)"><path className="k-steam" d="M81 40v-4h3v-4M88 40v-4h3v-4" /><path className="k-accent" d="M76 46h15v16a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3z" /><path className="k-handle" d="M91 50h3v8h-3" /><path className="k-dark" d="M78 46h11v3H78z" /></g> },
  write: { eyes: "down", left: [20, 68], right: [68, 60], front: <><rect className="k-accent" x="27" y="66" width="36" height="18" rx="2" /><rect className="k-page" x="29" y="64" width="32" height="18" rx="1" /><path className="k-lines k-write" pathLength="1" d="M33 69h22M33 75h15" />
    <g className="k-pencil"><path className="k-green" d="m60 66 12-16 5 4-12 16z" /><path className="k-page" d="m60 66-2 7 7-3z" /></g></> },
  search: { eyes: "open", left: [11, 54], right: [73, 60], front: <g className="k-look"><path className="k-stick" d="m66 58 9 10" /><circle className="k-glass" cx="57" cy="48" r="12" /><rect className="k-dark" x="53" y="40" width="8" height="16" rx="1" /></g> },
  flame: { eyes: "happy", left: [11, 54], right: [75, 50], front: <g className="k-flicker"><path className="k-fire" d="M85 14h4v6h4v7h3v15h-3v5H79v-5h-3V31h4v-7h5z" /><path className="k-page" d="M85 32h4v5h3v7H82v-7h3z" /></g> },
  juggle: { eyes: "up", left: [11, 48], right: [75, 48], behind: <>{smallCard("k-toss")}{smallCard("k-toss k-mid")}{smallCard("k-toss k-late")}</> },
};

function Eye({ x, kind }: { x: number; kind: Eyes }) {
  if (kind === "closed") return <rect x={x - 1.5} y="52" width="8" height="3" rx="1" />;
  if (kind === "happy") return <path className="k-smile" d={`M${x - 1.5} 53l4-5 4 5`} />;
  return <rect x={x + (kind === "up" ? 2 : 0)} y={kind === "down" ? 45 : kind === "up" ? 39 : 43} width="5" height={kind === "down" ? 9 : 12} rx="1" />;
}

export function Mascot({ scene, size = 72, className = "" }: { scene: Scene; size?: number; className?: string }) {
  const pose = poses[scene];
  return <svg className={"kalo-mascot " + className} data-scene={scene} viewBox="0 0 96 96" width={size} height={size} aria-hidden="true" focusable="false">
    {pose.behind}
    <g className="k-jump">
      <path className="k-legs" d={pose.sit ? "M26 82h12v6H26zM58 82h12v6H58z" : "M31 75h8v13h-8zM57 75h8v13h-8z"} />
      <g transform={pose.sit ? "translate(0 7)" : undefined}><g className="k-body">
        <rect className="k-card k-arm-left" x={pose.left[0]} y={pose.left[1]} width="10" height="8" rx="1.5" />
        <path className="k-card" d="M24 28h38l14 14v30a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4V32a4 4 0 0 1 4-4Z" />
        <path className="k-ear" d="M62 28l14 14H66a4 4 0 0 1-4-4Z" />
        <g className="k-dark k-eyes"><Eye x={35} kind={pose.eyes} /><Eye x={56} kind={pose.eyes} /></g>
        {pose.around}
      </g></g>
      {/* In front of the body, so a raised or working hand is never hidden behind the prop's owner. */}
      <rect className={scene === "think" ? "k-chin k-arm-right" : "k-card k-arm-right"} x={pose.right[0]} y={pose.right[1] + (pose.sit ? 7 : 0)} width="10" height="8" rx="1.5" />
      {pose.front}
    </g>
  </svg>;
}
