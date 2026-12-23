"use client";

import { dayOf, type Deck, type Workspace } from "../../lib/learning";
import { goalOf, learningTime, sitting, streak, week } from "../../lib/progress";
import { plural } from "../../lib/plural";
import { Icon } from "./icons";
import { MasteryRing, SubjectLevels } from "./progress-ui";

const weekday = new Intl.DateTimeFormat("de-CH", { weekday: "short", timeZone: "Europe/Zurich" });

/** Everything measured in one place, opened from the profile. */
export default function StatsView({ workspace, now, onOpenDeck }: { workspace: Workspace; now: number; onOpenDeck: (deck: Deck) => void }) {
  const summary = week(workspace, now);
  const current = streak(workspace, now);
  const goal = goalOf(workspace);
  const top = Math.max(goal, ...summary.days.map(item => item.points));
  const decks = workspace.decks.map(deck => ({
    deck, share: sitting(workspace, deck) / Math.max(1, deck.cards.length),
  })).sort((a, b) => b.share - a.share);
  const accuracy = summary.graded ? Math.round((summary.gradedCorrect / summary.graded) * 100) : null;

  return <>
    <header className="page-head"><h1>Statistik</h1></header>

    <div className="stat-grid">
      <div className="stat-tile" aria-label={plural(current.days, "Tag Streak", "Tage Streak")} title="Streak"><span className="flame" data-on={current.days > 0}><Icon kind="flame" filled={current.days > 0} /></span><strong>{current.days}</strong><small>{current.days === 1 ? "Tag Streak" : "Tage Streak"}</small></div>
      <div className="stat-tile" aria-label={summary.cards + " Karten bearbeitet"} title="Bearbeitete Karten"><Icon kind="cards" /><strong>{summary.cards}</strong><small>Karten diese Woche</small></div>
      <div className="stat-tile" aria-label={summary.secured + " Karten gelernt"} title="Gelernte Karten"><Icon kind="sparkle" /><strong>{summary.secured}</strong><small>Neu gelernt</small></div>
      <div className="stat-tile" aria-label={accuracy === null ? "Noch keine bewerteten Antworten" : accuracy + " Prozent richtig"} title="Richtige Antworten"><Icon kind="target" /><strong>{accuracy === null ? "–" : accuracy + "%"}</strong><small>Richtig beim Abfragen</small></div>
    </div>

    <section className="panel flow" aria-labelledby="week-title">
      <div className="section-head"><h2 id="week-title">Diese Woche</h2>
        {summary.minutes > 0 && <span className="learning-time"><Icon kind="clock" size="s" />{learningTime(summary.minutes)} gelernt</span>}</div>
      <div className="week-bars" role="img" aria-label={"Punkte von Montag bis Sonntag: " + summary.days.map(item => item.points).join(", ") + ". Tagesziel " + goal + " Punkte."}>
        <span className="goal-mark" style={{ bottom: "calc(22px + (100% - 22px) * " + goal / top + ")" }} aria-hidden="true"><span className="goal-number">{goal}</span></span>
        {summary.days.map(item => <span key={item.key} className="week-bar" data-reached={item.reached} data-today={item.key === dayOf(now)}>
          <i style={{ height: Math.max(2, (item.points / top) * 100) + "%" }} title={plural(item.cards, "Karte", "Karten") + " bearbeitet · " + plural(item.points, "Punkt", "Punkte")}>
            {/* The number sits on its bar, so even a single day of data reads at a glance. */}
            {item.points > 0 && <b aria-hidden="true">{item.points}</b>}</i>
          <small>{weekday.format(Date.parse(item.key + "T12:00:00Z"))}</small>
        </span>)}
      </div>

    </section>

    <SubjectLevels workspace={workspace} />

    {decks.length > 0 && <section aria-labelledby="mastery"><div className="section-head"><h2 id="mastery">Sets</h2></div>
      <ul className="panel mastery-list">{decks.map(({ deck, share }) => <li key={deck.id}><button aria-label={deck.title + ", " + Math.round(share * 100) + " Prozent sitzen"} onClick={() => onOpenDeck(deck)}><MasteryRing share={share} /><span>{deck.title}</span><Icon kind="chevronRight" size="s" /></button></li>)}</ul>
    </section>}

  </>;
}
