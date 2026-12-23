"use client";

import { useState } from "react";
import type { Workspace } from "../../lib/learning";
import { badgeDay, badges, badgeText, records, type Badge } from "../../lib/badges";
import { calendar, sitting, streak } from "../../lib/progress";
import type { FriendSummary } from "../../lib/social";
import { plural } from "../../lib/plural";
import { Icon } from "./icons";
import { Avatar } from "./progress-ui";
import { Sheet } from "./sheet";

type Props = {
  workspace: Workspace; now: number; profile: { name: string; picture: string | null; custom: boolean };
  friends: FriendSummary[]; onSets: () => void;
};

const longDate = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" });
const badgeFace = (badge: Badge) => <><Icon kind={badge.kind === "cards" ? "cards" : "flame"} filled={badge.earned && badge.kind === "streak"} size="s" /><strong>{badge.at}</strong><small>{badge.kind === "cards" ? "sitzen" : "Tage"}</small></>;

/** What was done for a badge and when, or how far it still is. */
function BadgeSheet({ badge, workspace, now, onClose }: { badge: Badge; workspace: Workspace; now: number; onClose: () => void }) {
  const best = records(workspace, now)[badge.kind];
  const day = badge.earned ? badgeDay(workspace, badge) : null;
  const left = badge.at - best;
  const sets = badge.kind === "cards" ? workspace.decks.map(deck => ({ deck, count: sitting(workspace, deck) })).filter(item => item.count).sort((a, b) => b.count - a.count).slice(0, 4) : [];
  return <Sheet title={badge.kind === "cards" ? badge.at + " Karten sitzen" : badge.at + " Tage Streak"} onClose={onClose}>
    <div className="badge-detail">
      <span className="badge" data-earned={badge.earned || undefined} data-kind={badge.kind} aria-hidden="true">{badgeFace(badge)}</span>
      <strong>{badge.earned ? day ? "Erreicht am " + longDate.format(Date.parse(day + "T12:00:00Z")) : "Erreicht" : "Noch " + (badge.kind === "cards" ? plural(left, "Karte", "Karten") : plural(left, "Tag", "Tage"))}</strong>
      {!badge.earned && <span className="meter" role="img" aria-label={best + " von " + badge.at}><i style={{ width: best / badge.at * 100 + "%" }} /></span>}
      <p className="muted">{badge.kind === "cards"
        ? badge.earned ? "Du hattest " + badge.at + " Karten gleichzeitig sicher im Kopf. Dein Bestwert sind " + best + "." : "Eine Karte sitzt, sobald du sie mehrmals nacheinander kannst. Dein Bestwert sind " + plural(best, "Karte", "Karten") + "."
        : badge.earned ? "Du hast dein Tagesziel an " + badge.at + " Tagen in Folge erreicht. Dein längster Streak sind " + best + " Tage." : "Erreiche dein Tagesziel an " + badge.at + " Tagen in Folge. Ein Ruhetag pro Woche ist erlaubt. Dein Bestwert sind " + plural(best, "Tag", "Tage") + "."}</p>
      {sets.length > 0 && <ul aria-label="Wo deine Karten sitzen">{sets.map(({ deck, count }) => <li key={deck.id}><span>{deck.title}</span><span>{count} von {deck.cards.length}</span></li>)}</ul>}
    </div>
  </Sheet>;
}

export default function ProfileView({ workspace, now, profile, friends, onSets }: Props) {
  const cards = workspace.decks.reduce((total, deck) => total + deck.cards.length, 0);
  const days = streak(workspace, now).days;
  const month = calendar(workspace, now);
  const list = badges(workspace, now);
  const [shown, setShown] = useState<Badge | null>(null);
  return <div className="profile-page">
    <section className="profile-head" aria-label="Profil">
      <Avatar name={profile.name} picture={profile.picture} size={84} />
      <h1 className="profile-title">{profile.name}</h1>
      <ul className="profile-metrics">
        {/* Each number keeps a short word: after a week away, a bare icon with a number says nothing. */}
        <li><button onClick={onSets} aria-label={plural(workspace.decks.length, "Set", "Sets") + " anzeigen"}><span className="metric-value"><Icon kind="library" />{workspace.decks.length}</span><small>{workspace.decks.length === 1 ? "Set" : "Sets"}</small></button></li>
        <li><span className="metric-value"><Icon kind="cards" />{cards}</span><small>{cards === 1 ? "Karte" : "Karten"}</small></li>
        <li data-active={days > 0}><span className="metric-value"><Icon kind="flame" filled={days > 0} />{days}</span><small>{days === 1 ? "Tag Streak" : "Tage Streak"}</small></li>
      </ul>
    </section>
    {cards > 0 && <section aria-labelledby="calendar"><div className="section-head"><h2 id="calendar">Lernkalender</h2></div>
      {/* The fill shows how much of the goal was done, a full day is solid, a covered rest day has a dashed edge. */}
      <div className="calendar" role="img" aria-label={"Tagesziel erreicht an " + plural(month.filter(day => day.reached).length, "Tag", "Tagen") + " der letzten fünf Wochen"}>
        {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(day => <small key={day}>{day}</small>)}
        {month.map(day => <span key={day.key} data-reached={day.reached || undefined} data-rest={day.rest || undefined} data-today={day.today || undefined} data-future={day.future || undefined}
          style={{ "--share": day.share } as React.CSSProperties}>{Number(day.key.slice(8))}</span>)}</div>
    </section>}
    {cards > 0 && <section aria-labelledby="badges"><div className="section-head"><h2 id="badges">Abzeichen <span className="count">{list.filter(badge => badge.earned).length}</span></h2></div>
      {/* Small cards like the ones you learn with: blank until earned. First row cards that sit, second row the longest streak. */}
      <ul className="badges">{list.map(badge => <li key={badge.kind + badge.at}><button className="badge" data-earned={badge.earned || undefined} data-kind={badge.kind}
        aria-label={badgeText(badge) + (badge.earned ? ", erreicht" : ", noch offen")} aria-haspopup="dialog" onClick={() => setShown(badge)}>{badgeFace(badge)}</button></li>)}</ul>
      {shown && <BadgeSheet badge={shown} workspace={workspace} now={now} onClose={() => setShown(null)} />}
    </section>}
    {friends.length > 0 && <section className="profile-friends" aria-labelledby="friends"><div className="section-head"><h2 id="friends">Freunde</h2></div><div className="friend-tiles">{friends.map(friend =>
      <div key={friend.id} className="friend-tile"><Avatar name={friend.name} picture={friend.picture} size={44} /><span>{friend.name}</span><span className="friend-streak" aria-label={plural(friend.shared, "Tag", "Tage") + " gemeinsam"} data-active={friend.shared > 0}><Icon kind="flame" filled={friend.shared > 0} size="s" />{friend.shared}</span></div>
    )}</div></section>}
  </div>;
}
