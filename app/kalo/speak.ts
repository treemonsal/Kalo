"use client";

import { useSyncExternalStore } from "react";
import { guessLanguage, localVoice, type SpeechLanguage } from "../../lib/speech";

function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
}

const none: SpeechSynthesisVoice[] = [];
let known = none;

// Browsers load their voices late and answer the first question with an empty list. Keep one stable list per content.
function voices() {
  if (!canSpeak()) return none;
  const next = window.speechSynthesis.getVoices();
  if (next.length !== known.length || next.some((voice, i) => voice !== known[i])) known = next.length ? [...next] : none;
  return known;
}

function subscribe(changed: () => void) {
  if (!canSpeak()) return () => undefined;
  const synth = window.speechSynthesis;
  synth.addEventListener?.("voiceschanged", changed);
  return () => synth.removeEventListener?.("voiceschanged", changed);
}

/** The voices of this device, updated once the browser has loaded them. */
export const useVoices = () => useSyncExternalStore(subscribe, voices, () => none);

/** Uses only voices that the browser explicitly marks as local. Without one, it stays silent. */
export function speak(text: string, language: SpeechLanguage = guessLanguage(text)) {
  if (!canSpeak() || !text.trim()) return false;
  const synth = window.speechSynthesis;
  const voice = localVoice(voices(), language);
  if (!voice) return false;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = 0.95;
  synth.speak(utterance);
  return true;
}
