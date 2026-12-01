"use client";

import { guessLanguage } from "../../lib/speech";

/**
 * Pronunciation with the browser's own voices: no service, no cost, nothing leaves the device.
 * The language is guessed per text, because many sets mix German terms with English or French ones.
 */
export function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
}

export function speak(text: string) {
  if (!canSpeak() || !text.trim()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
  const language = guessLanguage(text);
  utterance.lang = language;
  const voices = synth.getVoices();
  utterance.voice = voices.find(voice => voice.lang.replace("_", "-") === language)
    ?? voices.find(voice => voice.lang.toLowerCase().startsWith(language.slice(0, 2))) ?? null;
  utterance.rate = 0.95;
  synth.speak(utterance);
}
