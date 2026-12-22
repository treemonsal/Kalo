"use client";

import { useState } from "react";
import { dayOf, refreshing, type Deck, type Direction, type Workspace } from "../../lib/learning";
import { dayGreeting, dayNote, dayStats, daysAway, examIn, examPace, goalOf, hourOf, openCards, recentDecks, streak, type Step } from "../../lib/progress";
import { growthOf, homeScene, nextScene, SCENES, type Growth, type Scene } from "../../lib/mascot";
import { DeckTile } from "./deck-tile";
import { DailyHero, stepAction } from "./progress-ui";
import { Icon, RowIcon } from "./icons";
import { Mascot } from "./mascot";
import { haptic } from "./motion";
import { dateFormat, plural, type Draft } from "./types";

export type DueSet = { deck: Deck; side: Direction; count: number; oldest: number };
export type Recent = { deckId: string; title: string; mode: string; detail: string; progress: number; onOpen: () => void };
type Props = {
  workspace: Workspace; decks: Deck[]; busy: boolean; dueSets: DueSet[]; dueCount: number; dueByDeck: Map<string, number>; tidy?: { text: string; open: () => void; later: () => void }; nextReview: number; now: number; name?: string;
  recent?: Recent; step: Step; drafts: Draft[]; onStep: (step: Step) => void; onGoal: () => void; onDraft: (draft: Draft) => void; onSets: () => void;
  unsaved?: { title: string; onOpen: () => void; onDiscard: () => void };
  onReview: (item: DueSet) => void; onOpenDeck: (deck: Deck) => void; onCreate: () => void; onChat: () => void; onImport: () => void; onSample: () => void; onExamDate: (deck: Deck) => void;
};

/** Kalo on Home. The sprout grows with the day's goal; a tap makes him bounce and do something else. */
function HomeKalo({ scene, growth }: { scene: Scene; growth: Growth }) {
  const [turns, setTurns] = useState(0);
  let shown = scene;
  for (let i = 0; i < turns; i += 1) shown = nextScene(shown);
  return <button className="home-kalo" aria-label={"Kalo, " + ["noch eine Knospe", "ein Blatt", "zwei Blätter", "blüht"][growth]} onClick={() => { haptic(); setTurns(count => (count + 1) % SCENES.length); }}><span key={turns} data-turn={turns > 0 || undefined}><Mascot scene={shown} growth={growth} size={92} /></span></button>;
}

export default function HomeView({ workspace, decks, busy, dueSets, dueCount, dueByDeck, tidy, nextReview, now, name, recent, step, drafts, onStep, onGoal, onDraft, onSets, unsaved, onReview, onOpenDeck, onCreate, onChat, onImport, onSample, onExamDate }: Props) {
  const missingDates = decks.filter(deck => !deck.examDate);
  // The plan up to the exams: how many open cards a day, summed over every set with an upcoming exam.
  const paces = decks.map(deck => examPace(workspace, deck, now)).filter(item => item !== null);
  const perDay = paces.reduce((sum, item) => sum + item.perDay, 0);
  const exam = decks.map(deck => ({ deck, days: examIn(deck, now), open: openCards(workspace, deck).length }))
    .filter(item => item.days !== null && item.days <= 30).sort((a, b) => a.days! - b.days!)[0];
  const examFocus = exam ? examPace(workspace, exam.deck, now) : null;
  // Exactly one main action. An open learning round wins over a previous card view.
  const primary = step.kind === "resume"
    ? { deckId: step.deckId, label: "Weiterlernen", title: workspace.decks.find(deck => deck.id === step.deckId)?.title ?? step.label, detail: step.detail, progress: recent?.mode !== "Karten" ? recent?.progress : undefined, open: () => onStep(step) }
    : recent ? { deckId: recent.deckId, label: "Weiterlernen · " + recent.mode, title: recent.title, detail: recent.detail, progress: recent.progress, open: recent.onOpen }
      : step.kind === "review" && dueSets[0] ? { deckId: dueSets[0].deck.id, label: refreshing(dueSets[0].deck, now) ? "Vor der Prüfung auffrischen" : "Jetzt wiederholen", title: dueSets[0].deck.title, detail: plural(dueCount, "fällige Karte", "fällige Karten"), open: () => onReview(dueSets[0]) }
        : step.kind !== "done" ? { deckId: step.deckId, label: stepAction(step), title: workspace.decks.find(deck => deck.id === step.deckId)?.title ?? step.label, detail: step.detail, open: () => onStep(step) } : null;

  const primaryDeck = primary && workspace.decks.find(deck => deck.id === primary.deckId);
  const primaryExam = primaryDeck ? examIn(primaryDeck, now) : null;
  const primaryPace = primaryDeck ? examPace(workspace, primaryDeck, now) : null;
  const inDays = (days: number) => days === 0 ? "Prüfung heute" : "Prüfung in " + days + (days === 1 ? " Tag" : " Tagen");
  const nextExam = exam && exam.deck.id !== primaryDeck?.id ? exam : null;
  // Every set appears once: in the main card, in the exam line or here.
  const others = (decks.length ? decks : workspace.decks).filter(deck => deck.id !== primaryDeck?.id && deck.id !== nextExam?.deck.id);

  const today = streak(workspace, now);

  return <>
    <header className="page-head home-head"><div><h1>{dayGreeting(now)}{name ? ", " + name : ""}</h1><p>{dayNote(workspace, now)}</p></div>
      <HomeKalo scene={homeScene({ hour: hourOf(now), sets: workspace.decks.length, reached: today.todayDone, atRisk: today.atRisk, due: dueCount, away: daysAway(workspace, now) })} growth={growthOf(dayStats(workspace, dayOf(now)).points, goalOf(workspace))} /></header>

    {/* Comes long before the account is full, so saving never fails out of the blue. */}
    {tidy && <div className="tidy-note" role="status"><p>{tidy.text}</p><button className="button small" onClick={tidy.open}>Aufräumen</button>
      <button className="icon-button small" aria-label="Später" title="Später" onClick={tidy.later}><Icon kind="close" size="s" /></button></div>}

    {missingDates.length > 0 && <section className="panel exam-date-prompt" aria-labelledby="exam-date-prompt-title">
      <RowIcon kind="calendar" />
      <h2 id="exam-date-prompt-title">{missingDates.length === 1 ? "Prüfungstermin fehlt" : missingDates.length + " Prüfungstermine fehlen"}</h2>
      <button className="button primary small" disabled={busy} onClick={() => onExamDate(missingDates[0])}>Datum eintragen</button>
    </section>}

    {/* First start: what Kalo does, three ways to a first set, and a ready set to try every mode right away. */}
    {workspace.decks.length === 0 ? <section className="first-start" aria-labelledby="first-title">
      <h2 id="first-title">Dein erstes Set</h2>
      <p className="muted">Kalo fragt dich ab, bis die Karten sitzen, und holt sie vor der Prüfung rechtzeitig zurück.</p>
      <div className="first-ways">
        <button className="first-way" onClick={onChat}><RowIcon kind="chat" /><span><strong>Aus Unterlagen mit ChatGPT</strong><small>Skript oder Fotos, ChatGPT schreibt die Karten</small></span></button>
        <button className="first-way" onClick={onImport}><RowIcon kind="import" /><span><strong>Liste importieren</strong><small>Aus Quizlet, Excel oder CSV</small></span></button>
        <button className="first-way" onClick={onCreate}><RowIcon kind="edit" /><span><strong>Selbst schreiben</strong><small>Frage und Antwort, Karte für Karte</small></span></button>
      </div>
      <button className="button primary" disabled={busy} onClick={onSample}><Icon kind="cards" /> Beispielset ausprobieren</button>
    </section> : <>
      {primary ? <div className="learning-primary"><button className="continue-card" disabled={busy} onClick={primary.open}>
        {/* Title first, the kind of step below it as quiet meta: no label above the heading. An empty bar says nothing, so it only appears with progress. */}
        <span className="continue-copy"><strong>{primary.title}</strong><span className="continue-meta">{primary.label}</span>
          {primary.progress !== undefined && primary.progress > 0 && <span className="meter"><i style={{ width: Math.round(primary.progress * 100) + "%" }} /></span>}
        </span><span className="continue-go" aria-hidden="true"><Icon kind="forward" /></span>
      </button>
        {/* The exam belongs to this set, so it sits on the same card. The line opens the set, the card itself starts. */}
        {primaryDeck && <button className="primary-foot" onClick={() => onOpenDeck(primaryDeck)}>
          {primaryExam !== null ? <><Icon kind="calendar" size="s" /><span>{inDays(primaryExam)}{primaryPace ? " · " + primaryPace.perDay + " pro Tag" : ""}</span></> : <><Icon kind="cards" size="s" /><span>{plural(primaryDeck.cards.length, "Karte", "Karten")}</span></>}
          <span className="primary-open">Set öffnen</span><Icon kind="chevronRight" size="s" /></button>}
      </div> : <div className="daily-done"><Icon kind="check" />{decks.length === 0 ? <div><strong>Keine offenen Prüfungen</strong><p>Deine letzten Sets bleiben hier zum Auffrischen.</p></div>
        : <div><strong>Alles für heute geschafft</strong>{Number.isFinite(nextReview) && <p>Nächste Wiederholung {dateFormat.format(nextReview)}</p>}</div>}</div>}
      <DailyHero workspace={workspace} now={now} onGoal={onGoal} />
    </>}

    {(unsaved || drafts.length > 0) && <div className="home-tasks">
      {unsaved && <div className="home-task"><button className="text-button" onClick={unsaved.onOpen}><Icon kind="edit" /><span>{unsaved.title || "Neues Set"} weiterbearbeiten</span><Icon kind="chevronRight" size="s" /></button>
        <button className="icon-button small" aria-label="Lokalen Entwurf verwerfen" onClick={unsaved.onDiscard}><Icon kind="close" size="s" /></button></div>}
      {drafts.map(draft => <button key={draft.id} className="text-button" onClick={() => onDraft(draft)}><Icon kind="chat" /><span>{draft.title} · Entwurf prüfen</span><Icon kind="chevronRight" size="s" /></button>)}
    </div>}

    {dueSets.length > 0 && <section className="due-section" aria-label="Fällige Karten">
      <button className="due-alert" disabled={busy} onClick={() => onReview(dueSets[0])}>
        <span className="due-alert-count">{dueCount}</span><span className="due-alert-copy">Fällig</span><Icon kind="forward" />
      </button>
      {dueSets.length > 1 && <details className="due-sets"><summary><Icon kind="library" size="s" /> Aus {dueSets.length} Sets</summary>
        <ul className="due-list">{dueSets.map(item => <li key={item.deck.id + item.side}>
          <div><strong>{item.deck.title}</strong><span>{item.count} · {item.side === "front" ? "Vorderseite" : "Rückseite"}</span></div>
          <button className="icon-button" disabled={busy} onClick={() => onReview(item)} aria-label={item.deck.title + " wiederholen, " + item.count + " Karten"}><Icon kind="forward" /></button>
        </li>)}</ul>
      </details>}
    </section>}

    {nextExam && <button className="home-exam" onClick={() => onOpenDeck(exam.deck)}><RowIcon kind="calendar" /><span><strong>{exam.deck.title}</strong><span>{inDays(exam.days!)}{exam.open ? " · " + exam.open + " Karten offen" : ""}{examFocus ? " · " + examFocus.perDay + " pro Tag" : ""}</span></span><Icon kind="chevronRight" size="s" /></button>}
    {paces.length > 1 && <p className="exam-pace"><Icon kind="target" size="s" /> Für alle Prüfungen: {perDay} Karten pro Tag</p>}

    {others.length > 0 && <section aria-labelledby="recent" className="sets">
      <div className="section-head"><h2 id="recent">{primaryDeck || nextExam ? "Weitere Sets" : "Zuletzt"}</h2>
        <button className="text-button" onClick={onSets}>Alle Sets <Icon kind="chevronRight" size="s" /></button></div>
      <div className="decks">{recentDecks(workspace, 3, others).map(deck => <DeckTile key={deck.id} workspace={workspace} deck={deck} now={now} due={dueByDeck.get(deck.id) ?? 0} onOpen={onOpenDeck} />)}</div>
    </section>}
  </>;
}
