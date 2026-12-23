"use client";

import { dayOf, type Workspace } from "../../lib/learning";
import { dayStats, goalOf, levels, streak, week, type Step } from "../../lib/progress";
import { plural } from "../../lib/plural";
import { Icon } from "./icons";
import { finePointer } from "./motion";


/** A ring that fills with today's cards. Gold cards count twice. */
export function GoalRing({ points, goal, size = 64 }: { points: number; goal: number; size?: number }) {
  const progress = Math.min(1, points / Math.max(1, goal));
  const radius = 26;
  const length = 2 * Math.PI * radius;
  return <span className="goal-ring" data-done={progress >= 1} style={{ width: size, height: size }}
    role="img" aria-label={"Tagesziel: " + Math.min(points, goal) + " von " + goal + " Punkte"}>
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r={radius} className="ring-track" />
      <circle cx="32" cy="32" r={radius} className="ring-fill" strokeDasharray={length} strokeDashoffset={length * (1 - progress)} />
    </svg>
    <span className="ring-label">{progress >= 1 ? <Icon kind="check" /> : <><strong>{points}</strong><small>/{goal}</small></>}</span>
  </span>;
}

/** How much of a set sits, as a small ring with the percentage. */
export function MasteryRing({ share }: { share: number }) {
  const radius = 15;
  const length = 2 * Math.PI * radius;
  return <span className="mastery-ring" data-full={share >= 1} aria-hidden="true">
    <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r={radius} className="ring-track" /><circle cx="18" cy="18" r={radius} className="ring-fill" strokeDasharray={length} strokeDashoffset={length * (1 - share)} /></svg>
    {/* An empty ring is already clear; a «0» in every tile is only noise. */}
    <span>{share >= 1 ? <Icon kind="check" size="s" /> : share > 0 ? Math.round(share * 100) : null}</span>
  </span>;
}

/** Today's progress: points, streak and the seven days of this week as dots, filled once the goal was reached. */
export function DailyHero({ workspace, now, onGoal }: { workspace: Workspace; now: number; onGoal: () => void }) {
  const goal = goalOf(workspace);
  const today = dayStats(workspace, dayOf(now));
  const current = streak(workspace, now);
  const days = week(workspace, now).days;
  return <section className="hero compact" aria-label="Heute">
    <button className="hero-goal" onClick={onGoal} aria-label={"Tagesziel ändern, " + today.points + " von " + goal + " Punkten"} title="Tagesziel" data-done={today.points >= goal}>
      <Icon kind="target" /><strong>{today.points}<span className="metric-goal">/{goal} Punkte</span></strong>
    </button>
    <div className="hero-streak" data-active={current.days > 0} aria-label={plural(current.days, "Tag Streak", "Tage Streak")} title="Streak">
      <span className="flame"><Icon kind="flame" filled={current.days > 0} /></span><strong>{current.days}<span className="metric-goal"> {current.days === 1 ? "Tag" : "Tage"}</span></strong>
    </div>
    <div className="hero-week" role="img" aria-label={"Tagesziel erreicht an " + days.filter(day => day.reached).length + " von 7 Tagen dieser Woche"}>
      {days.map(day => <i key={day.key} data-reached={day.reached || undefined} data-today={day.key === dayOf(now) || undefined} />)}
    </div>
  </section>;
}

/** The next step in a few words: what and how much, so one more round feels small and concrete. */
export function stepAction(step: Step) {
  if (step.kind === "learn") return step.count === 1 ? "Nächste Karte lernen" : "Nächste " + step.count + " Karten";
  if (step.kind === "review") return plural(step.count, "fällige Karte", "fällige Karten") + " wiederholen";
  if (step.kind === "cram") return plural(step.count, "wacklige Karte", "wacklige Karten") + " pauken";
  if (step.kind === "resume") return "Runde fortsetzen";
  return step.label;
}

/** After a round: one more small step as the main action, stopping for today right below it. */
export function nextDock(step: Step, deckId: string, onStep: (step: Step) => void, onDone: () => void) {
  if (step.kind === "done") return { main: <button className="button primary" autoFocus={finePointer()} onClick={onDone}>Fertig für heute</button>, more: null };
  return {
    main: <button className="button primary next-step" autoFocus={finePointer()} onClick={() => onStep(step)}>
      <span>{stepAction(step)}{step.deckId !== deckId && <small>{step.label}</small>}</span></button>,
    more: <button className="text-button" onClick={onDone}>Fertig für heute</button>,
  };
}

export function GoalBanner({ workspace, now }: { workspace: Workspace; now: number }) {
  const goal = goalOf(workspace);
  const today = dayStats(workspace, dayOf(now));
  if (today.points < goal) return <p className="goal-line" aria-label={plural(goal - today.points, "Punkt", "Punkte") + " bis zum Tagesziel"}><GoalRing points={today.points} goal={goal} size={36} /><span>Noch {goal - today.points} bis zum Tagesziel</span></p>;
  const current = streak(workspace, now);
  return <p className="goal-line done"><GoalRing points={today.points} goal={goal} size={36} /><span>Tagesziel erreicht</span>
    <span className="goal-streak"><Icon kind="flame" filled />{plural(current.days, "Tag", "Tage")} in Folge</span></p>;
}

/** Own picture, or the first letter of the name without one. */
export function Avatar({ name, picture, size = 40 }: { name: string; picture?: string | null; size?: number }) {
  return <span className="avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42 }}>
    {/* A small data URL from the profile, image optimisation would add nothing. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {picture ? <img src={picture} alt="" width={size} height={size} /> : (name.trim()[0] ?? "K").toUpperCase()}
  </span>;
}

export function SubjectLevels({ workspace }: { workspace: Workspace }) {
  const list = levels(workspace);
  if (!list.length) return null;
  return <section aria-labelledby="subjects">
    <div className="section-head"><h2 id="subjects">Fächer</h2></div>
    <div className="levels">{list.map(item => <div className="level-card" key={item.subject}><div>
      <strong>{item.subject}<span>Stufe {item.level}</span></strong>
      <span className="meter"><i style={{ width: item.progress * 100 + "%" }} /></span>
      <small>{item.toNext === null ? "Höchste Stufe erreicht" : "Noch " + plural(item.toNext, "Karte", "Karten") + " bis Stufe " + (item.level + 1)}</small>
    </div></div>)}</div>
  </section>;
}

/** Shares a link with the system share sheet where available, otherwise copies it. Returns what happened. */
export async function shareLink(url: string, title: string): Promise<"shared" | "copied" | "failed"> {
  try {
    if (navigator.share && matchMedia("(hover: none)").matches) { await navigator.share({ title, url }); return "shared"; }
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "shared" : "failed";
  }
}

/** End of a card pass: share known (green), not yet (orange) and skipped (grey), like a donut chart. */
export function ResultDonut({ known, later, total }: { known: number; later: number; total: number }) {
  const radius = 52;
  const length = 2 * Math.PI * radius;
  const skipped = Math.max(0, total - known - later);
  const percent = Math.round((known / Math.max(1, total)) * 100);
  const unit = length / Math.max(1, total);
  // «Noch nicht» is the whole ring underneath and «Kann ich» lies on top: the two colours meet without a seam.
  const arc = (value: number, start: number, className: string) => value > 0 && <circle cx="64" cy="64" r={radius} className={"donut-segment " + className}
    strokeDasharray={value * unit + " " + (length - value * unit)} strokeDashoffset={-start * unit} />;
  return <div className="result" role="img" aria-label={percent + " Prozent kannst du. " + known + " kann ich, " + later + " noch nicht" + (skipped ? ", " + skipped + " übersprungen" : "") + "."}>
    <span className="donut">
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <circle cx="64" cy="64" r={radius} className={later > 0 ? "donut-segment donut-later" : "donut-track"} />
        {arc(known, 0, "donut-known")}
        {arc(skipped, known + later, "donut-skipped")}
      </svg>
      <span className="donut-label"><strong>{percent}<small>%</small></strong><span>kannst du</span></span>
    </span>
    <ul className="donut-legend" aria-hidden="true">
      <li className="donut-known"><span>Kann ich</span><strong>{known}</strong></li>
      <li className="donut-later"><span>Noch nicht</span><strong>{later}</strong></li>
      {skipped > 0 && <li className="donut-skipped"><span>Übersprungen</span><strong>{skipped}</strong></li>}
    </ul>
  </div>;
}
