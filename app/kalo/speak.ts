"use client";

import { guessLanguage, localVoice, type SpeechLanguage } from "../../lib/speech";

/**
 * Use only voices that the browser explicitly marks as local. Without one, do not speak.
 */
export function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
}

export function speak(text: string, language: SpeechLanguage = guessLanguage(text)) {
  if (!canSpeak() || !text.trim()) return false;
  const synth = window.speechSynthesis;
  const voice = localVoice(synth.getVoices(), language);
  if (!voice) return false;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = 0.95;
  synth.speak(utterance);
  return true;
}
