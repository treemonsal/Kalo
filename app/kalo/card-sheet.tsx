"use client";

import { useRef, useState, type FormEvent } from "react";
import { deckDigest, type Card, type CardInput, type Deck } from "../../lib/learning";
import { Icon } from "./icons";
import { finePointer } from "./motion";
import { Sheet } from "./sheet";
import type { Mutate } from "./types";

/**
 * One card without the whole editor: fix a typo or add a card in class. `card` null adds new ones; the sheet then stays
 * open, so the next card can follow right away.
 */
export function CardSheet({ deck, card, busy, mutate, onClose }: { deck: Deck; card: Card | null; busy: boolean; mutate: Mutate; onClose: () => void }) {
  const [front, setFront] = useState(card?.front ?? "");
  const [back, setBack] = useState(card?.back ?? "");
  const [examples, setExamples] = useState(card?.examples ?? "");
  const [added, setAdded] = useState(0);
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const first = useRef<HTMLTextAreaElement>(null);
  const changed = front.trim() !== (card?.front ?? "") || back.trim() !== (card?.back ?? "") || examples.trim() !== (card?.examples ?? "");
  const complete = Boolean(front.trim() && back.trim());

  /** Always builds on the newest known set and touches only this one card. After a conflict the newer set is here, so a second try fits. */
  async function store(cards: (CardInput & { id?: string })[]) {
    if (saving.current) return false;
    saving.current = true;
    setFailed(false);
    const result = await mutate({ type: "save", deckId: deck.id, title: deck.title, base: deckDigest(deck), cards }, { silent: true, queue: true });
    saving.current = false;
    setFailed(!result);
    return Boolean(result);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!complete) return;
    const text = { front: front.trim(), back: back.trim(), examples: examples.trim() };
    const known = card && deck.cards.some(item => item.id === card.id);
    if (!await store(known ? deck.cards.map(item => item.id === card.id ? { ...item, ...text } : item) : [...deck.cards, text])) return;
    if (card) { onClose(); return; }
    setAdded(count => count + 1);
    setFront(""); setBack(""); setExamples("");
    first.current?.focus();
  }

  return <Sheet title={card ? "Karte bearbeiten" : "Neue Karte"} className="card-sheet" guarded={changed} onClose={onClose}>
    <form className="flow" onSubmit={event => void submit(event)}>
      <label>Vorderseite<textarea ref={first} rows={2} maxLength={1500} value={front} autoFocus={!card || finePointer()} onChange={event => setFront(event.target.value)} /></label>
      <label>Rückseite<textarea rows={2} maxLength={1500} value={back} onChange={event => setBack(event.target.value)} /></label>
      <label>Beispiele (optional)<textarea rows={2} maxLength={6000} value={examples} onChange={event => setExamples(event.target.value)} /></label>
      {failed ? <p className="error-text" role="alert">Speichern ging nicht. Prüfe die Verbindung und versuche es nochmals.</p>
        : added > 0 ? <p className="quiet-line" role="status"><Icon kind="check" size="s" /> {added === 1 ? "1 Karte hinzugefügt" : added + " Karten hinzugefügt"}</p>
          : card && (front.trim() !== card.front || back.trim() !== card.back) ? <p className="muted">Mit neuem Text gilt die Karte wieder als neu.</p> : null}
      <div className="card-sheet-actions">
        {card && deck.cards.length > 1 && <button type="button" className="icon-button danger" aria-label="Karte löschen" title="Karte löschen" disabled={busy}
          onClick={async () => { if (await store(deck.cards.filter(item => item.id !== card.id))) onClose(); }}><Icon kind="trash" /></button>}
        <button className="button primary" disabled={busy || !complete || !changed || !card && deck.cards.length >= 400}>{card ? "Speichern" : "Hinzufügen"}</button>
      </div>
    </form>
  </Sheet>;
}
