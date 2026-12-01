/** Auto detection is a hint; the user can override ambiguous short words per card side. */
export type SpeechLanguage = "de-CH" | "en-GB" | "fr-CH";
export type SpeechPreference = "auto" | SpeechLanguage;
export function speechPreference(value: string | null): SpeechPreference {
  return value === "de-CH" || value === "en-GB" || value === "fr-CH" ? value : "auto";
}
const hints: [SpeechLanguage, RegExp][] = [
  ["en-GB", /\b(the|and|of|to|is|are|a|an|in|for|with|from|on|this|that|which|account|sheet|assets|liabilities|equity|goods|services|invoice|deadline|offer|contract|reminder|payment|receipt|customer|supplier|purchase|revenue|expense|profit|loss|hello|goodbye|please|thanks)\b/gi],
  ["fr-CH", /\b(le|la|les|un|une|des|du|de|et|est|sont|pour|avec|dans|qui|que|ce|cette|à|où|ç\w*)\b|[àâçéèêëîïôûùœ]/gi],
  ["de-CH", /\b(der|die|das|und|ist|sind|ein|eine|nicht|mit|von|zu|für|auf|im|den|dem|des|wird|werden|oder)\b|[äöüß]/gi],
];

export function guessLanguage(text: string): SpeechLanguage {
  let best: SpeechLanguage = "de-CH", score = 0;
  for (const [language, pattern] of hints) {
    const found = text.match(pattern)?.length ?? 0;
    // German wins ties: it is the language of the app and of most sets.
    if (found > score || (found === score && found > 0 && language === "de-CH")) { best = language; score = found; }
  }
  return best;
}

/** Never hand private card text to a remote or an unspecified default voice. */
export function localVoice<T extends { lang: string; localService: boolean }>(voices: readonly T[], language: SpeechLanguage): T | undefined {
  const local = voices.filter(voice => voice.localService === true);
  const tag = (voice: T) => voice.lang.replaceAll("_", "-").toLowerCase();
  return local.find(voice => tag(voice) === language.toLowerCase())
    ?? local.find(voice => tag(voice).split("-")[0] === language.slice(0, 2));
}
