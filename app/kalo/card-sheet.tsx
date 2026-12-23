"use client";

import { useRef, useState, type FormEvent } from "react";
import { MAX_CARDS, type Card, type Deck } from "../../lib/learning";
import { Icon } from "./icons";
import { finePointer } from "./motion";
import { Sheet } from "./sheet";
import type { EditCards } from "./types";

/**
 * One card without the whole editor: fix a typo or add a card in class. `card` null adds new ones; the sheet then stays
 * open, so the next card can follow right away.
 */
export function CardSheet({ deck, card, busy, onEdit, onClose }: { deck: Deck; card: Card | null; busy: boolean; onEdit: EditCards; onClose: () => void }) {
  const [front, setFront] = useState(card?.front ?? "");
  const [back, setBack] = useState(card?.back ?? "");
  const [examples, setExamples] = useState(card?.examples ?? "");
  const [added, setAdded] = useState(0);
  const [problem, setProblem] = useState("");
  const seen = useRef(card);
  const saving = useRef(false);
  const first = useRef<HTMLTextAreaElement>(null);
  const changed = front.trim() !== (card?.front ?? "") || back.trim() !== (card?.back ?? "") || examples.trim() !== (card?.examples ?? "");
  const complete = Boolean(front.trim() && back.trim());

  async function store(change: Parameters<EditCards>[1]) {
    if (saving.current) return false;
    saving.current = true;
    setProblem("");
    const outcome = await onEdit(deck.id, change);
    saving.current = false;
    if (outcome !== "saved") setProblem(outcome === "changed" ? "Diese Karte wurde inzwischen auf einem anderen Gerät geändert. Tippe nochmals, dann gilt deine Fassung."
      : "Speichern ging nicht. Prüfe die Verbindung und versuche es nochmals.");
    return outcome === "saved";
  }
  /** The card in the newest set. Another device may have changed it since this sheet opened: that is said once, before it is overwritten. */
  function known(target: Deck) {
    const current = target.cards.find(item => item.id === card?.id);
    const opened = seen.current;
    const same = !current || !opened || current.front === opened.front && current.back === opened.back && (current.examples ?? "") === (opened.examples ?? "");
    seen.current = current ?? opened;
    return { current, same };
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!complete) return;
    const text = { front: front.trim(), back: back.trim(), examples: examples.trim() };
    if (!await store(target => {
      const { current, same } = known(target);
      if (!same) return null;
      return current ? target.cards.map(item => item === current ? { ...item, ...text } : item) : [...target.cards, text];
    })) return;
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
      {problem ? <p className="error-text" role="alert">{problem}</p>
        : added > 0 ? <p className="quiet-line" role="status"><Icon kind="check" size="s" /> {added === 1 ? "1 Karte hinzugefügt" : added + " Karten hinzugefügt"}</p>
          : card && (front.trim() !== card.front || back.trim() !== card.back) ? <p className="muted">Mit neuem Text gilt die Karte wieder als neu.</p> : null}
      <div className="card-sheet-actions">
        {card && deck.cards.length > 1 && <button type="button" className="icon-button danger" aria-label="Karte löschen" title="Karte löschen" disabled={busy}
          onClick={async () => { if (await store(target => known(target).same ? target.cards.filter(item => item.id !== card.id) : null)) onClose(); }}><Icon kind="trash" /></button>}
        <button className="button primary" disabled={busy || !complete || !changed || !card && deck.cards.length >= MAX_CARDS}>{card ? "Speichern" : "Hinzufügen"}</button>
      </div>
    </form>
  </Sheet>;
}
