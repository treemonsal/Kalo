"use client";

import type { Direction, Filter } from "../../lib/learning";
import { Sheet } from "./sheet";
import { SpeechLanguageSelect } from "./speech-button";

type Props = {
  deckId: string; direction: Direction; filter: Filter; writing: boolean; starred: number; mistakes: number;
  onDirection: (value: Direction) => void; onFilter: (value: Filter) => void; onWriting: (value: boolean) => void; onClose: () => void;
};

/** Which cards, which side first, and how: everything that applies to all modes of a set. Each choice counts at once. */
export function OptionsSheet({ deckId, direction, filter, writing, starred, mistakes, onDirection, onFilter, onWriting, onClose }: Props) {
  const filters: [Filter, string][] = [["all", "Alle"], ["starred", "Markierte " + starred], ["mistakes", "Fehler " + mistakes]];
  const sides: [Direction, string][] = [["front", "Vorderseite"], ["back", "Rückseite"]];
  return <Sheet title="Lernoptionen" onClose={onClose}>
    <fieldset className="setting"><legend className="setting-label">Welche Karten</legend>
      <div className="appearance">{filters.map(([value, label]) => <label key={value}><input type="radio" name="filter" checked={filter === value} onChange={() => onFilter(value)} /><span>{label}</span></label>)}</div></fieldset>
    <fieldset className="setting"><legend className="setting-label">Was du zuerst siehst</legend>
      <div className="appearance">{sides.map(([value, label]) => <label key={value}><input type="radio" name="direction" checked={direction === value} onChange={() => onDirection(value)} /><span>{label}</span></label>)}</div></fieldset>
    <label className="switch-row"><span>Nur schreiben<small>Beim Lernen keine Auswahl, jede Antwort tippst du selbst</small></span><input type="checkbox" className="switch" checked={writing} onChange={event => onWriting(event.target.checked)} /></label>
    <SpeechLanguageSelect deckId={deckId} side="front" />
    <SpeechLanguageSelect deckId={deckId} side="back" />
  </Sheet>;
}
