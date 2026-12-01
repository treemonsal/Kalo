"use client";

import { useEffect, useState } from "react";
import { guessLanguage, speechPreference } from "../../lib/speech";
import { canSpeak, speak } from "./speak";
import { Icon } from "./icons";
import { useStored, writeStored } from "./storage";

/** One preference per physical card side, shared by preview and full-screen cards. */
export default function SpeechButton({ text, storageKey, className = "" }: { text: string; storageKey: string; className?: string }) {
  const preference = speechPreference(useStored(storageKey));
  const language = preference === "auto" ? guessLanguage(text) : preference;
  const [available, setAvailable] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => { queueMicrotask(() => setAvailable(canSpeak())); }, []);
  if (!available) return null;
  return <div className={"speech-controls " + className} onPointerDown={event => event.stopPropagation()}>
    <button type="button" className="icon-button speak-button" aria-label="Vorlesen" title="Vorlesen" onClick={() => {
      setNotice(speak(text, language) ? "" : "Keine Stimme für diese Sprache auf dem Gerät verfügbar.");
    }}><Icon kind="speaker" /></button>
    <select aria-label="Vorlesesprache" title="Vorlesesprache" value={preference} onChange={event => {
      writeStored(storageKey, speechPreference(event.target.value)); setNotice("");
    }}>
      <option value="auto">Auto</option><option value="de-CH">DE</option><option value="en-GB">EN</option><option value="fr-CH">FR</option>
    </select>
    {notice && <span className="speech-notice" role="status">{notice}</span>}
  </div>;
}
