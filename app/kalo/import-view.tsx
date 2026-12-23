"use client";

import { useState } from "react";
import { guessSeparator, MAX_CARDS, parseImport, readText, type CardInput, type ImportSeparator } from "../../lib/learning";
import { plural } from "../../lib/plural";

type Props = { room: number; onAccept: (cards: CardInput[]) => void; onError: (message: string) => void };

export default function ImportView({ room, onAccept, onError }: Props) {
  const [paste, setPaste] = useState("");
  /** Recognised in the text until someone chooses it. */
  const [chosen, setChosen] = useState<ImportSeparator | null>(null);
  const separator = chosen ?? guessSeparator(paste);
  const [imported, setImported] = useState<ReturnType<typeof parseImport> | null>(null);

  return <>
    <header className="page-head"><div><h1>Text importieren</h1>
      <p className="lead">Füge eine Liste ein oder öffne eine Datei aus Quizlet, Excel oder einer Tabelle.</p></div></header>
    <section className="panel flow">
      <label>Karten als Text<textarea rows={7} placeholder={"Frage\tAntwort"} value={paste} onChange={event => { setPaste(event.target.value); setImported(null); }} /></label>
      <label>Trennzeichen<select value={separator} onChange={event => { setChosen(event.target.value as ImportSeparator); setImported(null); }}>
        <option value={"\t"}>Tabulator (Quizlet und TSV)</option><option value=";">Semikolon (CSV)</option><option value=",">Komma (CSV)</option>
      </select></label>
      <p className="muted">Je eine Karte pro Zeile. Die erste Spalte ist die Vorderseite, die zweite die Rückseite.</p>
      <div className="actions"><label className="button file-button">Textdatei öffnen<input type="file" accept=".txt,.tsv,.csv,text/plain,text/tab-separated-values,text/csv" onChange={async event => {
        const file = event.currentTarget.files?.[0];
        // Otherwise the same file, corrected in Excel, could not be opened a second time.
        event.currentTarget.value = "";
        if (!file) return;
        if (file.size > 1_450_000) { onError("Diese Datei ist zu gross."); return; }
        try {
          const content = readText(new Uint8Array(await file.arrayBuffer()));
          setPaste(content);
          setChosen(null);
          setImported(null);
          onError("");
        } catch { onError("Diese Datei konnte nicht gelesen werden."); }
      }} /></label><button className="button primary" disabled={!paste.trim()} onClick={() => setImported(parseImport(paste, separator))}>Vorschau</button></div>
    </section>
    {imported && <section className="panel flow"><h2>{plural(imported.cards.length, "Karte", "Karten")} gefunden</h2>
      {imported.errors.length > 0 && <p role="alert" className="muted">{imported.errors.length === 1 ? "Zeile " + imported.errors[0] + " wird" : "Zeilen " + imported.errors.slice(0, 20).join(", ") + (imported.errors.length > 20 ? " und weitere" : "") + " werden"} übersprungen. Stimmt das Trennzeichen, und sind beide Spalten gefüllt?</p>}
      {imported.cards.length > room && <p role="alert" className="muted">Ein Set fasst höchstens {MAX_CARDS} Karten. Hier ist noch Platz für {room}.</p>}
      <div className="preview-list">{imported.cards.slice(0, 12).map((item, idx) => <div key={idx}><span>{item.front}</span><span>{item.back}</span></div>)}</div>
      <button className="button primary" disabled={!imported.cards.length || imported.cards.length > room} onClick={() => onAccept(imported.cards)}>Karten in den Editor übernehmen</button>
    </section>}
  </>;
}
