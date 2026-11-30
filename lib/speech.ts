/** Guesses the language of a card text for the browser voice. Pure, so it can be tested. */
const hints: [string, RegExp][] = [
  ["en-GB", /\b(the|and|of|to|is|are|a|an|in|for|with|from|on|this|that|which|account|sheet|assets|liabilities|equity|goods|services)\b/gi],
  ["fr-CH", /\b(le|la|les|un|une|des|du|de|et|est|sont|pour|avec|dans|qui|que|ce|cette|à|où|ç\w*)\b|[àâçéèêëîïôûùœ]/gi],
  ["de-CH", /\b(der|die|das|und|ist|sind|ein|eine|nicht|mit|von|zu|für|auf|im|den|dem|des|wird|werden|oder)\b|[äöüß]/gi],
];

export function guessLanguage(text: string) {
  let best = "de-CH", score = 0;
  for (const [language, pattern] of hints) {
    const found = text.match(pattern)?.length ?? 0;
    // German wins ties: it is the language of the app and of most sets.
    if (found > score || (found === score && found > 0 && language === "de-CH")) { best = language; score = found; }
  }
  return best;
}
