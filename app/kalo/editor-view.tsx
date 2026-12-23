"use client";

import { useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { MAX_CARDS, type Deck } from "../../lib/learning";
import { Icon } from "./icons";
import type { EditCard, Editor } from "./types";
import { emptyRow } from "./use-editor";

type Props = {
  editor: Editor; busy: boolean; subjects: string[];
  /** The set as it is stored now. It fills exam date and subject until they are changed here. */
  saved?: Deck;
  onChange: (update: (editor: Editor) => Editor) => void;
  onSave: (event: FormEvent) => void; onImport: () => void; onImportNew: () => void; onChat: () => void; onDiscard: () => void; onDelete: () => void;
};

export default function EditorView({ editor, saved, busy, subjects, onChange, onSave, onImport, onImportNew, onChat, onDiscard, onDelete }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [filled] = useState(() => new Set(editor.cards.filter(card => card.examples || card.frontAliases?.length || card.backAliases?.length).map(card => card.row)));
  const isNew = !editor.deckId && !editor.draftId;
  const fresh = isNew && editor.cards.every(card => !card.front.trim() && !card.back.trim());
  const update = (rowId: string, value: Partial<EditCard>) =>
    onChange(current => ({ ...current, cards: current.cards.map(c => c.row === rowId ? { ...c, ...value } : c) }));
  const move = (index: number, offset: number) => onChange(current => {
    const cards = [...current.cards];
    [cards[index], cards[index + offset]] = [cards[index + offset], cards[index]];
    return { ...current, cards };
  });
  /** The new card comes with the cursor in its first field. In one step with the tap, or the iPhone keeps its keyboard closed. */
  function add() {
    flushSync(() => onChange(current => ({ ...current, cards: [...current.cards, emptyRow()] })));
    list.current?.lastElementChild?.querySelector("textarea")?.focus();
  }
  const lines = (value: string) => value.split("\n").map(s => s.trim()).filter(Boolean);

  return <form className="editor" onSubmit={onSave}>
    <header className="page-head"><h1>{editor.draftId ? "Entwurf prüfen" : editor.deckId ? "Set bearbeiten" : "Neues Set"}</h1></header>
    {/* The two other ways to a set. For a set that exists already they are the pills in the bar. */}
    {isNew && <div className="actions editor-ways">
      <button type="button" className="chip" aria-label="Mit ChatGPT erstellen" disabled={busy} onClick={onChat}><Icon kind="chat" size="s" /> Mit ChatGPT</button>
      <button type="button" className="chip" aria-label="Karten importieren" disabled={busy} onClick={fresh ? onImportNew : onImport}><Icon kind="import" size="s" /> Importieren</button>
    </div>}
    <div className="panel editor-title flow"><label>Setname<input required maxLength={120} placeholder="Zum Beispiel Englisch Wortschatz" value={editor.title} onChange={event => onChange(current => ({ ...current, title: event.target.value }))} /></label>
      <div className="meta-panel">
        <label><span className="label-icon"><Icon kind="calendar" size="s" /> Prüfung</span><input type="date" value={editor.examDate ?? saved?.examDate ?? ""} onChange={event => onChange(current => ({ ...current, examDate: event.target.value }))} /></label>
        <label><span className="label-icon"><Icon kind="library" size="s" /> Fach</span><input list="subjects" value={editor.subject ?? saved?.subject ?? ""} maxLength={40} placeholder="Zum Beispiel W&G" onChange={event => onChange(current => ({ ...current, subject: event.target.value }))} /></label>
        <datalist id="subjects">{subjects.map(item => <option key={item} value={item} />)}</datalist>
      </div>
    </div>
    <div className="edit-list" ref={list}>
      {editor.cards.map((item, idx) => <div className="panel edit-card" key={item.row}>
        <div className="edit-head"><span className="eyebrow">Karte {idx + 1}</span><div>
          <button type="button" className="icon-button small" aria-label={"Karte " + (idx + 1) + " nach oben"} title="Nach oben" disabled={idx === 0} onClick={() => move(idx, -1)}><Icon kind="up" /></button>
          <button type="button" className="icon-button small" aria-label={"Karte " + (idx + 1) + " nach unten"} title="Nach unten" disabled={idx === editor.cards.length - 1} onClick={() => move(idx, 1)}><Icon kind="down" /></button>
          <button type="button" className="icon-button small" aria-label={"Karte " + (idx + 1) + " entfernen"} title="Karte entfernen" onClick={() => onChange(current => ({ ...current, cards: current.cards.filter(c => c.row !== item.row) }))}><Icon kind="trash" /></button>
        </div></div>
        <div className="two"><label>Vorderseite<textarea rows={2} maxLength={1500} value={item.front} onChange={event => update(item.row, { front: event.target.value })} /></label>
          <label>Rückseite<textarea rows={2} maxLength={1500} value={item.back} onChange={event => update(item.row, { back: event.target.value })} /></label></div>
        {/* Two fields are enough for most cards; examples and variants fold out, and start open where something is in them. */}
        <details open={filled.has(item.row) || undefined}><summary>Beispiele und Varianten</summary>
          <label>Beispiele<textarea rows={3} maxLength={6000} value={item.examples ?? ""}
            placeholder="Ein Satz mit dem Wort"
            onChange={event => update(item.row, { examples: event.target.value })} /></label>
          <p className="muted">Varianten gelten beim Schreiben auch als richtig, je eine pro Zeile.</p>
          <div className="two">
            <label>Varianten zur Vorderseite<textarea rows={2} defaultValue={item.frontAliases?.join("\n")} onChange={event => update(item.row, { frontAliases: lines(event.target.value) })} /></label>
            <label>Varianten zur Rückseite<textarea rows={2} defaultValue={item.backAliases?.join("\n")} onChange={event => update(item.row, { backAliases: lines(event.target.value) })} /></label>
        </div></details>
      </div>)}
    </div>
    {editor.draftId && <button type="button" className="text-button danger editor-delete" disabled={busy} onClick={onDiscard}><Icon kind="trash" size="s" /> Entwurf verwerfen</button>}
    {editor.deckId && <button type="button" className="text-button danger editor-delete" disabled={busy} onClick={onDelete}><Icon kind="trash" size="s" /> Set löschen</button>}
    {/* The minus that closes the page stands at the right end of this row, in the bar of the app. */}
    <div className="actions editor-actions">
      <button className="button primary" disabled={busy}><Icon kind="check" /> Speichern</button>
      <button type="button" className="button" disabled={editor.cards.length >= MAX_CARDS} onClick={add}><Icon kind="plus" /> Karte</button>
    </div>
  </form>;
}
