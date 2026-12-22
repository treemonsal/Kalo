"use client";

import type { Workspace } from "../../lib/learning";
import { badges, badgeText } from "../../lib/badges";
import { calendar, streak } from "../../lib/progress";
import type { FriendSummary } from "../../lib/social";
import { Icon } from "./icons";
import { Avatar } from "./progress-ui";

type Props = {
  workspace: Workspace; now: number; profile: { name: string; picture: string | null; custom: boolean };
  friends: FriendSummary[]; onSets: () => void;
};

export default function ProfileView({ workspace, now, profile, friends, onSets }: Props) {
  const cards = workspace.decks.reduce((total, deck) => total + deck.cards.length, 0);
  const days = streak(workspace, now).days;
  const month = calendar(workspace, now);
  const list = badges(workspace, now);
  return <>
    <section className="profile-head" aria-label="Profil">
      <Avatar name={profile.name} picture={profile.picture} size={84} />
      <h1 className="profile-title">{profile.name}</h1>
      <ul className="profile-metrics">
        {/* Each number keeps a short word: after a week away, a bare icon with a number says nothing. */}
        <li><button onClick={onSets} aria-label={workspace.decks.length + " Sets anzeigen"}><span className="metric-value"><Icon kind="library" />{workspace.decks.length}</span><small>Sets</small></button></li>
        <li><span className="metric-value"><Icon kind="cards" />{cards}</span><small>Karten</small></li>
        <li data-active={days > 0}><span className="metric-value"><Icon kind="flame" filled={days > 0} />{days}</span><small>{days === 1 ? "Tag Serie" : "Tage Serie"}</small></li>
      </ul>
    </section>
    {cards > 0 && <section aria-labelledby="calendar"><div className="section-head"><h2 id="calendar">Lernkalender</h2></div>
      {/* The fill shows how much of the goal was done, a full day is solid, a covered rest day has a dashed edge. */}
      <div className="calendar" role="img" aria-label={"Tagesziel erreicht an " + month.filter(day => day.reached).length + " Tagen der letzten fünf Wochen"}>
        {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(day => <small key={day}>{day}</small>)}
        {month.map(day => <span key={day.key} data-reached={day.reached || undefined} data-rest={day.rest || undefined} data-today={day.today || undefined} data-future={day.future || undefined}
          style={{ "--share": day.share } as React.CSSProperties}>{Number(day.key.slice(8))}</span>)}</div>
    </section>}
    {cards > 0 && <section aria-labelledby="badges"><div className="section-head"><h2 id="badges">Abzeichen <span className="count">{list.filter(badge => badge.earned).length}</span></h2></div>
      {/* Small cards like the ones you learn with: blank until earned. First row cards that sit, second row the longest streak. */}
      <ul className="badges">{list.map(badge => <li key={badge.kind + badge.at} data-earned={badge.earned || undefined} data-kind={badge.kind} aria-label={badgeText(badge) + (badge.earned ? ", erreicht" : ", noch offen")} title={badgeText(badge)}>
        <Icon kind={badge.kind === "cards" ? "cards" : "flame"} filled={badge.earned && badge.kind === "streak"} size="s" /><strong>{badge.at}</strong><small>{badge.kind === "cards" ? "sitzen" : "Tage"}</small></li>)}</ul>
    </section>}
    {friends.length > 0 && <section className="profile-friends" aria-label="Freunde"><div className="friend-tiles">{friends.map(friend =>
      <div key={friend.id} className="friend-tile"><Avatar name={friend.name} picture={friend.picture} size={44} /><span>{friend.name}</span><span className="friend-streak" aria-label={friend.shared + " Tage gemeinsam"} data-active={friend.shared > 0}><Icon kind="flame" filled={friend.shared > 0} size="s" />{friend.shared}</span></div>
    )}</div></section>}
  </>;
}
