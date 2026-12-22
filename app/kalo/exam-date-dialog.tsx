"use client";

import { useRef, useState, type FormEvent } from "react";
import type { Deck } from "../../lib/learning";
import { Sheet } from "./sheet";

type Props = { deck: Deck; busy: boolean; onClose: () => void; onSave: (date: string) => Promise<boolean> };

export default function ExamDateDialog({ deck, busy, onClose, onSave }: Props) {
  const saving = useRef(false);
  const [date, setDate] = useState(deck.examDate ?? "");
  const [failed, setFailed] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || saving.current || !date) return;
    saving.current = true; setFailed(false);
    const saved = await onSave(date).catch(() => false);
    saving.current = false;
    if (!saved) setFailed(true);
  }

  return <Sheet title="Prüfungsdatum" className="exam-date-dialog" onClose={onClose}>
    <form className="flow" onSubmit={event => void save(event)}>
      <label>Wann ist die Prüfung für «{deck.title}»?<input type="date" required autoFocus disabled={busy} value={date} onChange={event => setDate(event.target.value)} /></label>
      {failed ? <p className="error-text" role="alert">Speichern ging nicht. Prüfe die Verbindung und versuche es nochmals.</p>
        : <p className="muted">Ab dem Prüfungstag erscheint dieses Set nicht mehr auf Home. Im Tab Sets bleibt es.</p>}
      <button type="submit" className="button primary" disabled={busy || !date}>{busy ? "Wird gespeichert …" : "Speichern"}</button>
    </form>
  </Sheet>;
}
