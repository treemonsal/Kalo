"use client";

import { createContext, useContext } from "react";
import { cardLanguage, localVoice, speechPreference, type SpeechLanguage } from "../../lib/speech";
import type { Deck, Direction } from "../../lib/learning";
import { speak, useVoices } from "./speak";
import { Icon } from "./icons";
import { useStored, writeStored } from "./storage";

const languages: [SpeechLanguage, string][] = [["de-CH", "Deutsch"], ["en-GB", "Englisch"], ["fr-CH", "Französisch"]];
/** Every set has its own language per side: English vocabulary and French vocabulary must not share one setting. */
const storageKey = (deckId: string | undefined, side: Direction) => "kalo-speech:" + (deckId ? deckId + ":" : "") + side;

/** The sets of the account, so a single word can be read in the language of its set. */
export const NO_SETS: readonly Deck[] = [];
export const SpokenSets = createContext(NO_SETS);

/** Reads the visible side aloud. Without a matching voice on the device there is no button at all. */
export default function SpeechButton({ text, deckId, side, className = "" }: { text: string; deckId?: string; side: Direction; className?: string }) {
  const preference = speechPreference(useStored(storageKey(deckId, side)));
  const set = useContext(SpokenSets).find(deck => deck.id === deckId);
  const language = preference === "auto" ? cardLanguage(text, set, side) : preference;
  const voices = useVoices();
  if (!localVoice(voices, language)) return null;
  return <button type="button" className={"icon-button speak-button " + className} aria-label="Vorlesen" title="Vorlesen"
    onPointerDown={event => event.stopPropagation()} onClick={() => speak(text, language)}><Icon kind="speaker" /></button>;
}

/** The language of one side, set once per set in «Lernoptionen» instead of on every card. */
export function SpeechLanguageSelect({ deckId, side }: { deckId: string; side: Direction }) {
  const key = storageKey(deckId, side);
  const preference = speechPreference(useStored(key));
  const voices = useVoices();
  if (!voices.length) return null;
  return <label>{side === "front" ? "Vorderseite vorlesen" : "Rückseite vorlesen"}<select value={preference} onChange={event => writeStored(key, event.target.value === "auto" ? null : speechPreference(event.target.value))}>
    <option value="auto">Sprache erkennen</option>
    {languages.map(([value, label]) => <option key={value} value={value} disabled={!localVoice(voices, value)}>{label}{localVoice(voices, value) ? "" : " (keine Stimme)"}</option>)}
  </select></label>;
}
