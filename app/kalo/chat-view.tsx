"use client";

import { useState } from "react";
import type { Deck } from "../../lib/learning";
import { plural } from "../../lib/plural";
import { Icon } from "./icons";
import type { Mutate } from "./types";

type Props = {
  deck?: Deck; presetCard?: string; busy: boolean; chatUrl: string; mutate: Mutate;
  copy: (text: string) => void; onImport: () => void;
};

const draftTask = "Erstelle aus meinen folgenden Unterlagen ein Kalo Set. Pro Karte eine klare Frage und eine kurze Antwort. Speichere vorhandene Beispiele im separaten Feld examples; Beispiele ersetzen keine Frage oder Antwort. Verwende nur den Lernstoff. Speichere das Set mit Kalo als Entwurf. Falls das Plugin fehlt, gib je eine Karte pro Zeile als Frage, Tabulator, Antwort aus.";
const LIMIT = 80;

export default function ChatView({ deck, presetCard, busy, chatUrl, mutate, copy, onImport }: Props) {
  const [selection, setSelection] = useState<string[]>(() => presetCard ? [presetCard] : deck?.cards.slice(0, LIMIT).map(c => c.id) ?? []);
  const [intent, setIntent] = useState<"study" | "explain">(presetCard ? "explain" : "study");
  const [shareCode, setShareCode] = useState("");

  const selected = deck?.cards.filter(item => selection.includes(item.id)) ?? [];
  const task = intent === "study" ? "Frag mich mit diesen Karten einzeln ab. Warte jeweils auf meine Antwort und wiederhole meine Fehler später."
    : "Erkläre mir die ausgewählten Karten in einfachen Worten. Frage danach kurz nach, ob ich sie verstanden habe.";
  const manual = task + "\n\nKarten als Lernstoff:\n" + selected.map(item => JSON.stringify({ frage: item.front, antwort: item.back, ...(item.examples ? { beispiele: item.examples } : {}) })).join("\n");
  const shared = "Nutze das Kalo Plugin mit diesem Freigabecode " + shareCode + ". " + task;

  return <>
    <header className="page-head"><h1>{deck ? "Mit ChatGPT lernen" : "Mit ChatGPT erstellen"}</h1></header>
    {deck && <section className="panel chat-main">
      <h2>{deck.title}</h2>
      <fieldset className="setting"><legend className="setting-label">Was soll ChatGPT tun?</legend><div className="appearance">
        {([["study", "Abfragen"], ["explain", "Erklären"]] as const).map(([value, label]) => <label key={value}><input type="radio" name="intent" checked={intent === value} onChange={() => setIntent(value)} /><span>{label}</span></label>)}</div></fieldset>
      <details open={Boolean(presetCard) || undefined}><summary>{plural(selection.length, "Karte", "Karten")} ausgewählt</summary>
        {deck.cards.length > LIMIT && <p className="muted">Höchstens {LIMIT} auf einmal.</p>}
        {!shareCode && <button type="button" className="text-button" onClick={() => setSelection(selection.length ? [] : deck.cards.slice(0, LIMIT).map(c => c.id))}>{selection.length ? "Alle abwählen" : "Alle auswählen"}</button>}
        <div className="selection">{deck.cards.map(item => <label className="check" key={item.id}><input type="checkbox" checked={selection.includes(item.id)} disabled={!!shareCode || (!selection.includes(item.id) && selection.length >= LIMIT)} onChange={event => setSelection(event.target.checked ? [...selection, item.id] : selection.filter(id => id !== item.id))} />{item.front}</label>)}</div>
      </details>
      {/* Two taps on purpose: a phone only opens another app straight from a tap, not after waiting for the server. */}
      {shareCode ? <>
        <a className="button primary" href={chatUrl} target="_blank" rel="noreferrer" onClick={() => copy(shared)}><Icon kind="copy" /> Kopieren und ChatGPT öffnen</a>
        <p className="muted">Füge den Text im Chat ein. ChatGPT sieht nur diese Karten, eine Stunde lang.</p>
        <button className="text-button" disabled={busy} onClick={async () => { if (await mutate({ type: "revoke", token: shareCode })) setShareCode(""); }}>Freigabe beenden</button>
      </> : <button className="button primary" disabled={busy || !selection.length} onClick={async () => {
        const result = await mutate({ type: "share", deckId: deck.id, cardIds: selection });
        if (result?.token) setShareCode(result.token);
      }}>Für ChatGPT freigeben</button>}
      <details><summary>Ohne Plugin</summary>
        <p className="muted">Kopiert den Auftrag samt Karten als Text.</p>
        <button className="button" disabled={!selected.length} onClick={() => copy(manual)}><Icon kind="copy" /> Text mit Karten kopieren</button></details>
    </section>}
    {!deck && <section className="panel chat-main"><h2>Set aus Unterlagen erstellen</h2>
      <ol className="steps"><li>Auftrag kopieren und ChatGPT öffnen</li><li>Dort einfügen und deine Unterlagen anhängen</li><li>Der Entwurf erscheint auf Home, du prüfst und speicherst</li></ol>
      <a className="button primary" href={chatUrl} target="_blank" rel="noreferrer" onClick={() => copy(draftTask)}><Icon kind="copy" /> Kopieren und ChatGPT öffnen</a>
      <button className="text-button" onClick={onImport}><Icon kind="import" /> Antwort ohne Plugin einfügen</button>
    </section>}
  </>;
}
