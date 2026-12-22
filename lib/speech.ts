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

function evidence(text: string) {
  let best: SpeechLanguage = "de-CH", score = 0;
  for (const [language, pattern] of hints) {
    const found = text.match(pattern)?.length ?? 0;
    // German wins ties: it is the language of the app and of most sets.
    if (found > score || (found === score && found > 0 && language === "de-CH")) { best = language; score = found; }
  }
  return { language: best, score };
}
export const guessLanguage = (text: string): SpeechLanguage => evidence(text).language;

type SpokenSet = { title: string; subject?: string | null; cards: readonly { front: string; back: string }[] };
type Side = "front" | "back";
const sides = new WeakMap<SpokenSet, Partial<Record<Side, SpeechLanguage | null>>>();

/** What one side of a set is written in. A single «house» says little, all words of the side together usually do. */
function sideLanguage(set: SpokenSet, side: Side): SpeechLanguage | null {
  const known = sides.get(set) ?? {};
  if (known[side] !== undefined) return known[side];
  const text = (which: Side) => set.cards.map(card => card[which]).join("\n");
  const found = evidence(text(side));
  let language = found.score ? found.language : null;
  if (!language) {
    // Vocabulary without any telling word: the title names the foreign language, and German is the side with capitals.
    const topic = set.title + " " + (set.subject ?? "");
    const foreign = /englis[ch]/i.test(topic) ? "en-GB" : /franz|fran[cç]ais|french/i.test(topic) ? "fr-CH" : null;
    const capitals = (which: Side) => text(which).match(/^\p{Lu}/gmu)?.length ?? 0;
    const here = capitals(side), there = capitals(side === "front" ? "back" : "front");
    if (foreign && here !== there) language = here < there ? foreign : "de-CH";
  }
  sides.set(set, { ...known, [side]: language });
  return language;
}

/** A whole sentence speaks for itself; a single word follows the rest of its side. */
export function cardLanguage(text: string, set: SpokenSet | undefined, side: Side): SpeechLanguage {
  const own = evidence(text);
  return own.score >= 2 ? own.language : (set && sideLanguage(set, side)) ?? own.language;
}

/** Never hand private card text to a remote or an unspecified default voice. */
export function localVoice<T extends { lang: string; localService: boolean }>(voices: readonly T[], language: SpeechLanguage): T | undefined {
  const local = voices.filter(voice => voice.localService === true);
  const tag = (voice: T) => voice.lang.replaceAll("_", "-").toLowerCase();
  return local.find(voice => tag(voice) === language.toLowerCase())
    ?? local.find(voice => tag(voice).split("-")[0] === language.slice(0, 2));
}
