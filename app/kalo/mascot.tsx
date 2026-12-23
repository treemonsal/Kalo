"use client";

import type { ReactNode } from "react";
import type { Growth, Scene } from "../../lib/mascot";

/**
 * Kalo, the mascot: a taro sprout, because kalo is the Hawaiian word for taro. A soft bulb with a heart-shaped leaf
 * that grows with the day's goal. Drawn on a 96 grid; each scene breathes and moves softly (styles/mascot.css) and
 * stands still with reduced motion.
 */
type Eyes = "open" | "closed" | "happy" | "down" | "up" | "sad" | "big";
/** `held` belongs to the hands and moves with the body; `front` floats freely around him. */
type Pose = { eyes: Eyes; left: [number, number]; right: [number, number]; behind?: ReactNode; held?: ReactNode; front?: ReactNode; around?: ReactNode };

const note = (x: number, y: number, className: string) => <path className={className} d={`M${x + 4} ${y}h7v5h-4v8a3 3 0 0 1-3 3h-1a3 3 0 0 1 0-6h1z`} />;
const letterZ = (x: number, y: number, size: number, className: string) =>
  <path className={className} d={`M${x} ${y}h${size}l${-size} ${size}h${size}`} />;
const smallCard = (className: string) => <g className={className}><g className="k-spin"><rect x="42" y="2" width="12" height="15" rx="3" className="k-paper" /><path className="k-lines" d="M45.5 7.5h5M45.5 11.5h3" /></g></g>;

/** Hands are given by their centre; the bulb spans x 19 to 77 and y 34 to 87. */
const poses: Record<Scene, Pose> = {
  idle: { eyes: "open", left: [19, 66], right: [77, 66] },
  wave: { eyes: "happy", left: [19, 67], right: [79, 52] },
  read: { eyes: "down", left: [24, 77], right: [72, 77], held: <g>
    <path className="k-cover" d="M22 69q13-3 26 2 13-5 26-2v20q-13-3-26 2-13-5-26-2z" /><path className="k-paper" d="M25 67q12-2 23 3 11-5 23-3v19q-12-2-23 3-11-5-23-3z" />
    <path className="k-lines" d="M30 73q7-.5 13 1.5M30 79q7-.5 13 1.5M66 73q-7-.5-13 1.5M66 79q-7-.5-13 1.5" /><path className="k-turn" d="M48 70q11-5 23-3v19q-12-2-23 3z" /></g> },
  music: { eyes: "happy", left: [21, 71], right: [75, 71],
    around: <><path className="k-band" d="M21 57C19 20 77 20 75 57" /><rect className="k-paper" x="14" y="49" width="12" height="19" rx="6" /><rect className="k-paper" x="70" y="49" width="12" height="19" rx="6" /></>,
    front: <>{note(86, 26, "k-prop k-float")}{note(0, 22, "k-prop k-float k-late")}</> },
  sleep: { eyes: "closed", left: [23, 78], right: [73, 78], front: <>{letterZ(84, 30, 7, "k-z")}{letterZ(88, 14, 9, "k-z k-late")}</> },
  cheer: { eyes: "happy", left: [18, 49], right: [78, 49], behind: <g className="k-confetti">
    <circle className="k-petal" cx="12" cy="24" r="3" /><circle className="k-cheek" cx="85" cy="22" r="3" /><circle className="k-paper" cx="24" cy="10" r="2.5" /><circle className="k-petal" cx="90" cy="38" r="2.5" /><circle className="k-cheek" cx="6" cy="40" r="2.5" /></g> },
  think: { eyes: "up", left: [19, 68], right: [60, 73], front: <><circle className="k-prop k-dot" cx="79" cy="36" r="2.5" /><circle className="k-prop k-dot k-mid" cx="85" cy="26" r="3.5" /><circle className="k-prop k-dot k-late" cx="90" cy="12" r="5" /></> },
  coffee: { eyes: "open", left: [19, 67], right: [76, 68], held: <g className="k-sip"><path className="k-steam" d="M82 48q-3-3 0-6t0-6M89 48q-3-3 0-6t0-6" /><path className="k-handle" d="M92 58h2a4 4 0 0 1 0 8h-2" /><path className="k-paper" d="M77 53h16v14a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z" /><path className="k-dark" d="M79 55h12v3H79z" /></g> },
  write: { eyes: "down", left: [26, 80], right: [71, 73], held: <><rect className="k-cover" x="28" y="75" width="36" height="17" rx="4" /><rect className="k-paper" x="30" y="73" width="32" height="17" rx="3" /><path className="k-lines k-write" pathLength="1" d="M35 79h21M35 84h14" />
    <g className="k-pencil"><path className="k-petal" d="m61 74 10-14 5 4-10 14z" /><path className="k-paper" d="m61 74-2 7 7-3z" /></g></> },
  search: { eyes: "open", left: [19, 67], right: [76, 74], held: <g className="k-look"><path className="k-stick" d="m67 64 8 9" /><circle className="k-glass" cx="59" cy="56" r="11" /><ellipse className="k-dark" cx="59" cy="56" rx="4.5" ry="6.5" /><circle className="k-paper" cx="60.5" cy="53" r="1.6" /></g> },
  flame: { eyes: "happy", left: [19, 67], right: [78, 60], held: <g className="k-flicker"><path className="k-fire" d="M87 24c1 8 9 11 9 21a9.5 9.5 0 0 1-19 0c0-5 3-7 4-11 2 1 3 2 3 4 3-4 4-8 3-14z" /><path className="k-petal" d="M87 41c1 3 4 4 4 8a4.5 4.5 0 0 1-9 0c0-4 4-5 5-8z" /></g> },
  rain: { eyes: "happy", left: [22, 69], right: [74, 69], behind: <g className="k-rain">
    <path className="k-drop" d="M2 8v7M95 2v7" /><path className="k-drop k-mid" d="M8 34v7M90 40v7" /><path className="k-drop k-late" d="M-2 52v7M97 62v7" /></g> },
  /* He talks with his hands: the mouth opens and closes, and the words fly off to the side. */
  talk: { eyes: "open", left: [19, 66], right: [76, 70], front: <><path className="k-word" d="M80 42q4-4 9-5" /><path className="k-word k-mid" d="M83 50h11" /><path className="k-word k-late" d="M82 58q5 2 9 5" /></> },
  /* The leaf hangs, the hands too, and now and then a tear rolls down. */
  sad: { eyes: "sad", left: [21, 76], right: [75, 76], front: <path className="k-tear" d="M35 62.5c2.2 3 3.2 4.6 3.2 6.2a3.2 3.2 0 0 1-6.4 0c0-1.6 1-3.2 3.2-6.2z" /> },
  /* Hands folded, eyes wide open. */
  plead: { eyes: "big", left: [42.5, 77], right: [53.5, 77], held: <ellipse className="k-hand k-arm-left" cx="42.5" cy="77" rx="6" ry="5" /> },
  /* His own little rain cloud. */
  gloom: { eyes: "sad", left: [21, 76], right: [75, 76], front: <g className="k-cloud-move">
    <path className="k-drop" d="M34 25v6M62 25v6" /><path className="k-drop k-late" d="M48 27v6" />
    <path className="k-cloud" d="M30 21a8.5 8.5 0 0 1-1-17 12 12 0 0 1 21.5-4.5A9.5 9.5 0 0 1 66 5a8 8 0 0 1 0 16z" /></g> },
  juggle: { eyes: "up", left: [18, 60], right: [78, 60], behind: <>{smallCard("k-toss")}{smallCard("k-toss k-mid")}{smallCard("k-toss k-late")}</> },
};

function Eye({ x, kind }: { x: number; kind: Eyes }) {
  if (kind === "closed") return <path className="k-line" d={`M${x - 4} 56q4 3.5 8 0`} />;
  if (kind === "happy") return <path className="k-line" d={`M${x - 4} 58q4-5.5 8 0`} />;
  // The brows rise towards the middle: that alone makes the difference between tired and sad.
  if (kind === "sad") return <><path className="k-line k-brow" d={x < 48 ? `M${x - 5} 50.5l7.5-3.5` : `M${x + 5} 50.5l-7.5-3.5`} />
    <ellipse className="k-dark" cx={x} cy="58" rx="3.6" ry="4.6" /><circle className="k-paper" cx={x + 1.2} cy="56" r="1.3" /></>;
  if (kind === "big") return <><path className="k-line k-brow" d={x < 48 ? `M${x - 5} 47.5l7-3` : `M${x + 5} 47.5l-7-3`} />
    <ellipse className="k-dark" cx={x} cy="57" rx="5.6" ry="6.6" /><circle className="k-paper" cx={x + 1.8} cy="54" r="2.2" /><circle className="k-paper" cx={x - 2} cy="60" r="1.2" /></>;
  const y = kind === "down" ? 59 : kind === "up" ? 53 : 56;
  return <><ellipse className="k-dark" cx={x + (kind === "up" ? 1.5 : 0)} cy={y} rx="3.4" ry={kind === "down" ? 3.8 : 5} /><circle className="k-paper" cx={x + (kind === "up" ? 2.5 : 1)} cy={y - (kind === "down" ? 1.4 : 2.2)} r="1.2" /></>;
}

/** In the rain one broad leaf arches over his head. */
const umbrella = <><path className="k-stem" d="M48 37V16" /><path className="k-leaf" d="M9 26C13-2 83-2 87 26 79 20 70 19 62 23 57 18 39 18 34 23 26 19 17 20 9 26Z" /><path className="k-vein" d="M48 14v-5M41 14l-10-3M55 14l10-3" /></>;
const leaf = "M0 0C-5-8 3-16 12-13 20-10 26-4 30 1 23 6 17 12 10 12 2 12-4 7 0 0Z";
/** 0 bud, 1 leaf, 2 a second leaf, 3 in bloom. */
function Leaves({ growth }: { growth: Growth }) {
  if (growth === 0) return <><path className="k-stem" d="M48 37q0-6 1-9" /><path className="k-leaf" d="M49 31c-7-3-6-13 3-17 5 7 4 14-3 17z" /></>;
  return <>
    {growth >= 2 && <g className="k-leaf-two"><path className="k-stem" d="M47 37q-1-8-7-12" /><path className="k-leaf k-leaf-back" transform="translate(40 25) rotate(200) scale(.8 -.8)" d={leaf} /></g>}
    <path className="k-stem" d="M48 37q0-9 4-14" /><g className="k-tip"><path className="k-leaf" transform="translate(52 23) rotate(-24)" d={leaf} /><path className="k-vein" d="M54 22l14-6" /></g>
    {growth === 3 && <g className="k-bloom"><path className="k-stem" d="M47.5 36q-1-12 0-20" />{[0, 72, 144, 216, 288].map(turn => <circle key={turn} className="k-petal" cx="47" cy="6" r="4.2" transform={`rotate(${turn} 47 11)`} />)}<circle className="k-cheek" cx="47" cy="11" r="3" /></g>}
  </>;
}

export function Mascot({ scene, growth = 1, size = 72, className = "" }: { scene: Scene; growth?: Growth; size?: number; className?: string }) {
  const pose = poses[scene];
  return <svg className={"kalo-mascot " + className} data-scene={scene} data-growth={growth} viewBox="0 0 96 96" width={size} height={size} aria-hidden="true" focusable="false">
    {/* A new scene is a new group: he gives a little squash and the props come out of his hands, instead of a hard cut. */}
    <g key={scene} className="k-enter">
    {pose.behind}
    <g className="k-jump">
      <ellipse className="k-foot" cx="37" cy="87" rx="7.5" ry="4.5" /><ellipse className="k-foot" cx="59" cy="87" rx="7.5" ry="4.5" />
      <g className="k-body">
        <g className="k-leaves">{scene === "rain" ? umbrella : <Leaves growth={growth} />}</g>
        <ellipse className="k-hand k-arm-left" cx={pose.left[0]} cy={pose.left[1]} rx="6" ry="5" />
        <path className="k-bulb" d="M48 33C61 33 70 42 75 56 81 74 72 88 48 88S15 74 21 56C26 42 35 33 48 33Z" />
        <path className="k-shade" d="M75.5 57.5C80.5 74.5 71.5 88 48 88 33 88 23.5 82.5 20 74.5 38 84 66 82 75.5 57.5Z" />
        {/* A soft light from the upper left makes the bulb round. */}
        <path className="k-light" d="M27.5 53C30 46.5 34.5 41.5 40 39.5" />
        <ellipse className="k-cheek" cx="29.5" cy="64.5" rx="4" ry="2.6" /><ellipse className="k-cheek" cx="66.5" cy="64.5" rx="4" ry="2.6" />
        <g className="k-gaze"><g className="k-eyes"><Eye x={38} kind={pose.eyes} /><Eye x={58} kind={pose.eyes} /></g></g>
        {scene === "cheer" || scene === "talk" ? <path className="k-dark k-speak" d="M43.5 62.5h9a4.5 5 0 0 1-9 0z" /> : <path className="k-line k-mouth" d={scene === "sleep" ? "M46 64h4" : scene === "plead" ? "M45.5 67.5q2.5-2 5 0" : scene === "sad" || scene === "gloom" ? "M44 67.5q4-4 8 0" : "M44.5 63q3.5 3 7 0"} />}
        {pose.around}
      </g>
      {/* In front of the body, so a raised or working hand is never hidden behind it. The same motion as the body keeps both hands on him. */}
      <g className="k-body">
        {pose.held && <g className="k-held">{pose.held}</g>}
        <ellipse className="k-hand k-arm-right" cx={pose.right[0]} cy={pose.right[1]} rx="6" ry="5" />
      </g>
      {pose.front}
    </g>
    </g>
  </svg>;
}
