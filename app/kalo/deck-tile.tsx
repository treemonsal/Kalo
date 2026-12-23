"use client";

import { useContext, useRef, useState } from "react";
import type { Deck, Workspace } from "../../lib/learning";
import { examIn, sitting } from "../../lib/progress";
import { plural } from "../../lib/plural";
import { useHold } from "./hold";
import { Icon } from "./icons";
import { MasteryRing } from "./progress-ui";
import { SetActionsContext, SetMenu } from "./set-menu";

/** One set in a grid: how much sits, how many cards, what is due, the exam and the subject. Holding it opens a quick menu. */
export function DeckTile({ workspace, deck, now, due, onOpen }: { workspace: Workspace; deck: Deck; now: number; due: number; onOpen: (deck: Deck) => void }) {
  const actions = useContext(SetActionsContext);
  const tile = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const hold = useHold(() => onOpen(deck), actions && deck.cards.length ? () => setAnchor(tile.current!.getBoundingClientRect()) : undefined);
  const done = sitting(workspace, deck);
  const exam = examIn(deck, now);
  const share = done / Math.max(1, deck.cards.length);
  return <><button ref={tile} className="deck-tile" {...hold} data-held={anchor ? "true" : undefined}
    aria-label={deck.title + ", " + plural(deck.cards.length, "Karte", "Karten") + ", " + Math.round(share * 100) + " Prozent sitzen" + (due ? ", " + due + " fällig" : "") + (exam !== null ? ", Prüfung in " + exam + " Tagen" : "")}>
    <MasteryRing share={share} />
    <span className="tile-title">{deck.title}</span>
    <span className="tile-meta" aria-hidden="true">
      <span><Icon kind="cards" size="s" /> {deck.cards.length}</span>
      {due > 0 && <span className="due-badge"><Icon kind="repeat" size="s" /> {due}</span>}
      {exam !== null && <span className="exam-badge"><Icon kind="calendar" size="s" /> {exam === 0 ? "heute" : exam + " T."}</span>}
      {deck.subject && <span className="subject-badge">{deck.subject}</span>}
    </span>
  </button>
    {anchor && actions && <SetMenu deck={deck} anchor={anchor} actions={actions} onClose={() => setAnchor(null)} />}</>;
}
