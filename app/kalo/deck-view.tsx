"use client";

import { useEffect, useState } from "react";
import { dayOf, dueCards, reviewQueue, type Card, type Deck, type Direction, type Filter, type Workspace, type Session } from "../../lib/learning";
import { examIn, examPace, sitting } from "../../lib/progress";
import { Icon, IconPill, type IconKind } from "./icons";
import ProgressLine from "./progress-beam";
import DeckPreview from "./deck-preview";
import { OptionsSheet } from "./options-sheet";
import { CardSheet } from "./card-sheet";
import { bestTime } from "./match-best";
import { seconds } from "../../lib/match";
import { EXAM_MIN_CARDS, gradeText } from "../../lib/exam";
import { lastGrade } from "./exam-grade";
import { matchesCard } from "../../lib/sets";
import { leftScene } from "../../lib/mascot";
import { Mascot } from "./mascot";
import type { Mutate, View } from "./types";

type Props = {
  workspace: Workspace; deck: Deck; time: number; busy: boolean;
  /** The view before this one. Coming out of a round that is not finished, Kalo is sad and shows how much is left. */
  from: View | null;
  direction: Direction; filter: Filter; writing: boolean;
  onDirection: (value: Direction) => void; onFilter: (value: Filter) => void; onWriting: (value: boolean) => void;
  mutate: Mutate; onCards: () => void; onCardsAt: (cardId: string) => void; onStart: (mode: "learn" | "cram" | "review") => void;
  onResume?: () => void; onStar: (cardId: string, starred: boolean) => void;
  onResumeSession: (session: Session) => void;
  onMatch: () => void; onExam: () => void;
};

/** When nothing is due: «später» (today), «ab morgen» or «in 3 Tagen», by calendar day in Zurich. Short enough for one line in the tile. */
function whenDue(at: number, now: number) {
  const days = Math.round((Date.parse(dayOf(at) + "T12:00:00Z") - Date.parse(dayOf(now) + "T12:00:00Z")) / 86_400_000);
  return days <= 0 ? "später" : days === 1 ? "ab morgen" : "in " + days + " Tagen";
}

export default function DeckView(props: Props) {
  const { workspace, deck, time, busy, direction, filter, writing } = props;
  const visible = deck.cards.filter(item => filter === "all" || (filter === "starred"
    ? item.starred : workspace.mistakes[deck.id + ":" + direction]?.includes(item.id)));
  const ready = reviewQueue(workspace, visible, direction, time).length;
  const due = dueCards(workspace, visible, direction, time).length;
  // The same rule as the tile on Home and in the profile, so a set never shows two different numbers.
  const done = sitting(workspace, deck);
  // When the next card of this side comes due, for «0 fällig · morgen».
  const next = visible.reduce((soonest, card) => {
    const at = Date.parse(workspace.reviews[card.id + ":" + direction]?.due ?? "");
    return at > time && at < soonest ? at : soonest;
  }, Infinity);
  const open = visible.filter(card => (workspace.progress[card.id + ":" + direction]?.streak ?? 0) < 2).length;
  const starred = deck.cards.filter(card => card.starred).length;
  const saved = workspace.passes?.[deck.id + ":" + direction];
  const resume = saved && !saved.done && saved.filter === filter && saved.index > 0 ? saved : null;
  const exam = examIn(deck, time);
  const live = workspace.session?.deckId === deck.id && !workspace.session.done ? workspace.session : null;
  const pace = examPace(workspace, deck, time);
  // «Weitermachen» already offers the open round or, without one, the first paused one. Only the others are listed.
  const paused = (workspace.pausedSessions ?? []).filter(item => item.deckId === deck.id).slice(live ? 0 : 1);
  // Only a round that was really begun counts as left; a look inside or the break between two rounds does not.
  const left = props.from === "study" && live && live.cursor > 0 ? live.queue.length - live.cursor
    : props.from === "cards" && resume ? visible.length - resume.index : 0;
  const goOn = left && props.from === "cards" ? props.onCards : props.onResume;
  const [best, setBest] = useState<number | null>(null);
  const [grade, setGrade] = useState<number | null>(null);
  useEffect(() => { queueMicrotask(() => { setBest(bestTime(deck.id)); setGrade(lastGrade(deck.id)); }); }, [deck.id]);
  const [options, setOptions] = useState(false);
  /** The card in the sheet: one of the set, «new», or none. */
  const [editing, setEditing] = useState<Card | "new" | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const listed = query?.trim() ? deck.cards.filter(card => matchesCard(card, query)) : deck.cards;
  const allModes: { mode: "cards" | "learn" | "cram" | "review" | "match" | "exam"; icon: IconKind; title: string; text: string }[] = [
    { mode: "learn", icon: "target", title: "Lernen", text: open + " offen" },
    { mode: "review", icon: "repeat", title: "Wiederholen", text: due ? due + " fällig" : Number.isFinite(next) ? whenDue(next, time) : "0 fällig" },
    { mode: "cards", icon: "cards", title: "Karten", text: resume ? "weiter bei " + (resume.index + 1) + " von " + visible.length : String(visible.length) },
    { mode: "cram", icon: "bolt", title: "Pauken", text: String(visible.length) },
    { mode: "match", icon: "match", title: "Zuordnen", text: visible.length < 2 ? "ab 2 Karten" : best ? "Bestzeit " + seconds(best) : "auf Zeit" },
    { mode: "exam", icon: "exam", title: "Probeprüfung", text: visible.length < EXAM_MIN_CARDS ? "ab " + EXAM_MIN_CARDS + " Karten" : grade ? "Letzte Note " + gradeText(grade) : "mit Note" },
  ];
  // Eine Hauptaktion: neue Karten lernen, sonst fällige wiederholen. Die übrigen Modi stehen kleiner darunter.
  const lead = !open && (due || ready) ? "review" : "learn";
  const modes = [...allModes.filter(m => m.mode === lead), ...allModes.filter(m => m.mode !== lead)];

  return <>
    <header className="page-head">
      <div>
        <h1>{deck.title}</h1>
        <div className="deck-summary">
          <ProgressLine progress={done / Math.max(1, deck.cards.length)} />
          <span aria-label={done + " von " + deck.cards.length + " Karten gelernt"}>{done}/{deck.cards.length}</span>
          {due > 0 && <span className="due-badge" aria-label={due + " fällig"}><Icon kind="repeat" size="s" />{due}</span>}
        </div>
      </div>
    </header>

    {visible.length > 0 && <DeckPreview key={deck.id + ":" + direction + ":" + filter} deckId={deck.id} cards={visible} direction={direction} onExpand={props.onCardsAt} />}

    {goOn && <button className="continue-card compact" data-left={left > 0 || undefined} onClick={goOn}>
      {left > 0 && <Mascot scene={leftScene(left)} size={64} />}
      {/* Says what continues and where, so the choice between resuming and starting anew is clear. */}
      <span className="continue-copy"><strong>Weitermachen</strong><span className="continue-meter">{left > 0
        ? left === 1 ? "Nur noch eine Karte" : left <= 3 ? "Nur noch " + left + " Karten" : "Schon Schluss? Noch " + left + " Karten"
        : live
        ? { learn: "Lernen", cram: "Pauken", review: "Wiederholen" }[live.mode] + (live.mode === "learn" ? " · Runde " + live.round : " · Frage " + (live.cursor + 1) + " von " + live.queue.length)
        : "Offene Runde"}</span></span>
      <span className="continue-go" aria-hidden="true"><Icon kind="forward" /></span>
    </button>}

    {paused.length > 0 && <details className="advanced paused-rounds">
      <summary><Icon kind="clock" size="s" /> {paused.length === 1 ? "Noch eine offene Runde" : "Noch " + paused.length + " offene Runden"}</summary>
      <ul>{paused.map(s => <li key={s.id}>
        <button onClick={() => props.onResumeSession(s)} disabled={busy}>
          <Icon kind={s.mode === "learn" ? "target" : s.mode === "cram" ? "bolt" : "repeat"} />
          <span><strong>{s.mode === "learn" ? "Lernen" : s.mode === "cram" ? "Pauken" : "Wiederholen"}</strong>
            <span>{deck.cards.find(c => c.id === s.queue[s.cursor])?.[s.direction]}</span></span>
          <small>{s.cursor + 1}/{s.queue.length}</small><Icon kind="forward" size="s" />
        </button></li>)}</ul>
    </details>}

    <div className="study-modes">
      {modes.map(item => <button key={item.mode} className={item.mode === lead ? "mode lead" : "mode"} data-mode={item.mode} data-quiet={item.mode === lead && goOn ? true : undefined} disabled={item.mode === "match" ? visible.length < 2 : item.mode === "exam" ? visible.length < EXAM_MIN_CARDS : !visible.length || (busy && item.mode !== "cards")}
        onClick={() => item.mode === "cards" ? props.onCards() : item.mode === "match" ? props.onMatch() : item.mode === "exam" ? props.onExam() : props.onStart(item.mode)}>
        <IconPill kind={item.icon} /><strong>{item.title}</strong><small className="mode-count">{item.text}</small>
      </button>)}
    </div>

    {exam !== null && pace && <p className="deck-exam" data-soon={exam <= 3}><Icon kind="calendar" /> {pace.perDay} {pace.perDay === 1 ? "Karte" : "Karten"} pro Tag bis zur Prüfung</p>}

    {/* The choice applies to every mode above, so it reads like a sentence and opens a sheet. */}
    <button className="chip options-pill" aria-haspopup="dialog" onClick={() => setOptions(true)}><Icon kind="sliders" size="s" /><span className="sr-only">Lernoptionen: </span>
      <span>{[filter === "starred" ? "Markierte Karten" : filter === "mistakes" ? "Letzte Fehler" : "Alle Karten", direction === "back" ? "Rückseite zuerst" : "Vorderseite zuerst", ...(writing ? ["nur schreiben"] : [])].join(" · ")}</span></button>
    {options && <OptionsSheet deckId={deck.id} direction={direction} filter={filter} writing={writing} starred={starred} mistakes={deck.cards.filter(card => workspace.mistakes[deck.id + ":" + direction]?.includes(card.id)).length}
      onDirection={props.onDirection} onFilter={props.onFilter} onWriting={props.onWriting} onClose={() => setOptions(false)} />}
    {!visible.length && <p className="quiet-line"><Icon kind="alert" /> In dieser Auswahl sind keine Karten. Tippe auf die Lernoptionen und wähle andere.</p>}

    <section className="set-list" aria-labelledby="cards-title">
      <div className="section-head"><h2 id="cards-title">{deck.cards.length} {deck.cards.length === 1 ? "Karte" : "Karten"}</h2><div className="head-actions">
        {deck.cards.length > 8 && <button className="icon-button" aria-label="Karten durchsuchen" title="Suchen" aria-expanded={query !== null} onClick={() => setQuery(query === null ? "" : null)}><Icon kind={query === null ? "search" : "close"} /></button>}
        <button className="icon-button" aria-label="Karte hinzufügen" title="Karte hinzufügen" disabled={deck.cards.length >= 400} onClick={() => setEditing("new")}><Icon kind="plus" /></button></div></div>
      {query !== null && <label className="search sets-search"><Icon kind="search" /><span className="sr-only">Karten durchsuchen</span>
        <input type="search" enterKeyHint="search" autoFocus value={query} placeholder="In diesem Set suchen" onChange={event => setQuery(event.target.value)} /></label>}
      {listed.length ? <ul className="panel card-rows">{listed.map(item => <li key={item.id}>
        {/* A tap opens this one card, so a typo is fixed without the whole editor. */}
        <button className="row-open" aria-label={"Karte bearbeiten: " + item.front} onClick={() => setEditing(item)}><span className="row-front">{item.front}</span><span className="row-back">{item.back}</span></button>
        <button className="icon-button star" aria-label={(item.starred ? "Markierung entfernen: " : "Markieren: ") + item.front} aria-pressed={item.starred}
          title={item.starred ? "Markierung entfernen" : "Markieren"} onClick={() => props.onStar(item.id, !item.starred)}><Icon kind="star" filled={item.starred} /></button>
      </li>)}</ul> : <p className="muted">Keine Karte mit diesem Text.</p>}
    </section>
    {editing && <CardSheet deck={deck} card={editing === "new" ? null : editing} busy={busy} mutate={props.mutate} onClose={() => setEditing(null)} />}
  </>;
}
