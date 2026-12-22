"use client";

import { useState } from "react";
import type { Deck, Workspace } from "../../lib/learning";
import { filterSets, SET_ORDERS, type SetOrder } from "../../lib/sets";
import { DeckTile } from "./deck-tile";
import { EmptyState } from "./feedback";
import { Icon } from "./icons";
import { useStored, writeStored } from "./storage";

const labels: Record<SetOrder, string> = { recent: "Zuletzt gelernt", title: "Name", exam: "Prüfung", open: "Am wenigsten sitzt" };
const ORDER_KEY = "kalo-sets-order";

/** Every set in one place: search, subjects and the order you prefer. */
export default function SetsView({ workspace, now, dueByDeck, onOpenDeck, onCreate }: {
  workspace: Workspace; now: number; dueByDeck: Map<string, number>; onOpenDeck: (deck: Deck) => void; onCreate: () => void;
}) {
  const [search, setSearch] = useState("");
  const [subject, setSubject] = useState<string | null>(null);
  const stored = useStored(ORDER_KEY);
  const order = SET_ORDERS.find(item => item === stored) ?? "recent";
  const total = workspace.decks.length;
  const subjects = [...new Set(workspace.decks.map(deck => deck.subject).filter((item): item is string => Boolean(item)))].sort((a, b) => a.localeCompare(b, "de-CH"));
  const active = subject && subjects.includes(subject) ? subject : null;
  const decks = filterSets(workspace, { search, subject: active, order }, now);

  return <section className="sets-view" aria-labelledby="sets-title">
    <header className="page-head sets-head"><h1 id="sets-title">Sets</h1>
      {total > 1 && <label className="sets-order"><Icon kind="sort" size="s" /><span aria-hidden="true">{labels[order]}</span>
        {/* The native picker lies invisibly on top, so the row is only as wide as the chosen word. */}
        <select aria-label="Reihenfolge" value={order} onChange={event => writeStored(ORDER_KEY, event.target.value)}>{SET_ORDERS.map(item => <option key={item} value={item}>{labels[item]}</option>)}</select></label>}
    </header>
    {total > 2 && <label className="search sets-search"><Icon kind="search" /><span className="sr-only">Sets und Karten durchsuchen</span>
      <input type="search" enterKeyHint="search" value={search} placeholder="Sets und Karten" onChange={event => setSearch(event.target.value)} /></label>}
    {subjects.length > 1 && <div className="subject-chips" role="group" aria-label="Fach">
      {[null, ...subjects].map(item => <button key={item ?? ""} className="chip" aria-pressed={active === item} onClick={() => setSubject(item)}>{item ?? "Alle"}</button>)}</div>}
    {decks.length ? <div className="decks">{decks.map(deck => <DeckTile key={deck.id} workspace={workspace} deck={deck} now={now} due={dueByDeck.get(deck.id) ?? 0} onOpen={onOpenDeck} />)}</div>
      : total ? <EmptyState scene="search" title="Nichts gefunden"><button className="button" onClick={() => { setSearch(""); setSubject(null); }}>Suche zurücksetzen</button></EmptyState>
        : <EmptyState scene="wave" title="Dein erstes Set"><button className="button primary" onClick={onCreate}><Icon kind="plus" /> Set erstellen</button></EmptyState>}
  </section>;
}
