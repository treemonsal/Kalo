"use client";

import { useState } from "react";
import type { Direction, Filter } from "../../lib/learning";
import { Sheet } from "./sheet";
import { SpeechLanguageSelect } from "./speech-button";

type Props = {
  deckId: string; strict: boolean; direction: Direction; filter: Filter; writing: boolean; starred: number; mistakes: number;
  onDirection: (value: Direction) => void; onFilter: (value: Filter) => void; onWriting: (value: boolean) => void; onStrict: (value: boolean) => Promise<boolean>; onClose: () => void;
};

/** Which cards, which side first, and how: everything that applies to all modes of a set. Each choice counts at once. */
export function OptionsSheet({ deckId, strict, direction, filter, writing, starred, mistakes, onDirection, onFilter, onWriting, onStrict, onClose }: Props) {
  // Belongs to the set and is saved with it. The switch moves at once and only goes back when saving fails.
  const [exact, setExact] = useState(strict);
  const filters: [Filter, string][] = [["all", "Alle"], ["starred", "Markierte " + starred], ["mistakes", "Fehler " + mistakes]];
  const sides: [Direction, string][] = [["front", "Vorderseite"], ["back", "Rückseite"]];
  return <Sheet title="Lernoptionen" onClose={onClose}>
    <fieldset className="setting"><legend className="setting-label">Welche Karten</legend>
      <div className="appearance">{filters.map(([value, label]) => <label key={value}><input type="radio" name="filter" checked={filter === value} onChange={() => onFilter(value)} /><span>{label}</span></label>)}</div></fieldset>
    <fieldset className="setting"><legend className="setting-label">Was du zuerst siehst</legend>
      <div className="appearance">{sides.map(([value, label]) => <label key={value}><input type="radio" name="direction" checked={direction === value} onChange={() => onDirection(value)} /><span>{label}</span></label>)}</div></fieldset>
    <label className="switch-row"><span>Nur schreiben<small>Beim Lernen keine Auswahl, jede Antwort tippst du selbst</small></span><input type="checkbox" className="switch" checked={writing} onChange={event => onWriting(event.target.checked)} /></label>
    <label className="switch-row"><span>Streng korrigieren<small>{exact ? "Akzente und jeder Buchstabe zählen, nur gross und klein nicht" : "Aus: Akzente und kleine Tippfehler sind kein Fehler"}</small></span>
      <input type="checkbox" className="switch" checked={exact} onChange={event => { const value = event.target.checked; setExact(value); void onStrict(value).then(saved => { if (!saved) setExact(!value); }); }} /></label>
    <SpeechLanguageSelect deckId={deckId} side="front" />
    <SpeechLanguageSelect deckId={deckId} side="back" />
  </Sheet>;
}
