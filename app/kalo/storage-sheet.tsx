"use client";

import type { Deck, Workspace } from "../../lib/learning";
import { lastUsed, unusedDecks } from "../../lib/progress";
import { plural } from "../../lib/plural";
import { Icon } from "./icons";
import { Sheet } from "./sheet";

export type Room = { used: number; limit: number };
/** From here on the app suggests tidying up, long before saving would fail. */
export const CROWDED = 0.85;
const DAY = 86_400_000;

function ago(at: number, now: number) {
  const months = Math.floor((now - at) / DAY / 30);
  return months >= 12 ? "vor über einem Jahr" : months >= 2 ? "vor " + months + " Monaten" : "vor " + plural(Math.max(1, Math.round((now - at) / DAY)), "Tag", "Tagen");
}

/** How many cards like the ones already there still fit, rounded, because it is only an estimate. */
export function roomLeft({ used, limit }: Room, cards: number) {
  const each = cards >= 50 ? used / cards : 550;
  const left = Math.max(0, (limit - used) / each);
  const step = left >= 10_000 ? 1000 : left >= 1000 ? 100 : 10;
  return (Math.floor(left / step) * step).toLocaleString("de-CH");
}

/** Sets that nobody has needed for a long time, to delete right here. */
export function StorageSheet({ workspace, storage, now, busy, onDelete, onClose }: { workspace: Workspace; storage: Room; now: number; busy: boolean; onDelete: (deck: Deck) => void; onClose: () => void }) {
  const cards = workspace.decks.reduce((total, deck) => total + deck.cards.length, 0);
  const share = storage.used / storage.limit;
  const unused = unusedDecks(workspace, now);
  const used = unused.length ? null : lastUsed(workspace);
  // Nothing old, but hardly any room: then the ones used longest ago come first.
  const list = unused.length || share < CROWDED ? unused : workspace.decks.map(deck => ({ deck, at: used?.get(deck.id) ?? 0 })).sort((a, b) => a.at - b.at).slice(0, 12);
  return <Sheet title="Speicher" onClose={onClose}>
    <div className="flow">
      <div className="storage-line"><span className="meter" data-full={share > CROWDED || undefined}><i style={{ width: Math.min(100, Math.max(1, share * 100)) + "%" }} /></span><span>{Math.round(share * 100)} %</span></div>
      <p className="muted">{plural(cards, "Karte", "Karten")} gespeichert, Platz für rund {roomLeft(storage, cards)} weitere.</p>
      {list.length ? <><h3>{unused.length ? "Lange nicht gebraucht" : "Am längsten nicht gebraucht"}</h3>
        <ul className="old-sets">{list.map(({ deck, at }) => <li key={deck.id}><span><strong>{deck.title}</strong><small>{plural(deck.cards.length, "Karte", "Karten")} · {at ? ago(at, now) : "noch nie gelernt"}</small></span>
          <button className="icon-button" aria-label={deck.title + " löschen"} title="Löschen" disabled={busy} onClick={() => onDelete(deck)}><Icon kind="trash" /></button></li>)}</ul></>
        : <p className="muted">Alle Sets waren in den letzten zwei Monaten in Gebrauch.</p>}
    </div>
  </Sheet>;
}
