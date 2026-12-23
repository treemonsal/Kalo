/** How a typed answer is compared with the card: exactly for a strict set, otherwise like a friendly teacher. */

const plain = (text: string) => text.normalize("NFC").toLocaleLowerCase("de-CH").trim().replace(/\s+/g, " ");
/** Marks a keyboard picks by itself: an iPhone types ’ where a card says '. Letter for letter, so the length stays. */
const marks = (text: string) => text.replace(/[‘’ʼ`′]/g, "'").replace(/[“”„«»″]/g, '"').replace(/[‐‑–—−]/g, "-");

/** The same text for case, spacing, quotes, dashes, 1'000 or 1000, and closing punctuation. */
export function canon(text: string) {
  const even = marks(plain(text)).replace(/\s*([/%])\s*/g, "$1").trim().replace(/(\d)[' ](?=\d{3}(?!\d))/g, "$1");
  // A card may ask for nothing but a sign, such as «?».
  return even.replace(/^[¿¡]\s*|[\s.!?…;,:]+$/g, "") || even;
}

/** Words in brackets: a note such as «(école)» or an ending such as «Käufer(in)». Never a formula: 3(x+2) and =SUMME(A1:A3) stay whole. */
const NOTE = /(^|\s|\p{L}{2})[([]([\p{L}\p{M}\p{N}\s.,'’§/-]*\p{L}{2}[\p{L}\p{M}\p{N}\s.,'’§/-]*)[)\]]/gu;

/** The unit of a quantity, as in «4 (kg)», «80 (km/h)» or «30 (Tage)». A year with a note, «1848 (Bundesverfassung)», has none. */
const UNIT = /^[+-]?[\d.,’' ]+[([]\s*(?:[kmµ]?g|[kcdmµ]?m[²³23]?|[hcdm]?l|[kmg]?wh?|[kmgt]b|ha|std|min|sek|mio|mrd|stk|pers|chf|fr|rp|eur|usd|gbp|franken|rappen|euros?|dollars?|prozent|promille|grad|gramm|kilo(?:gramm|meter)?|tonnen?|(?:zenti|milli)?meter|(?:dezi|milli)?liter|sekunden?|minuten?|stunden?|tage?|wochen?|monate?|quartale?|semester|jahre?|stück|personen)(?![\p{L}\p{N}])/iu;

/** What counts for one answer of a card: «la matière (école)» is also right without the note, with or without its brackets. */
function variants(text: string) {
  const whole = text.trim();
  if (whole.startsWith("=")) return [text]; // A spreadsheet expression, not a note.
  const open = text.replace(NOTE, "$1$2").trim();
  // The unit of a quantity is part of the answer, only its brackets are not.
  return [...new Set(UNIT.test(whole) ? [text, open] : [text, text.replace(NOTE, "$1").trim(), open])];
}
export const forms = (text: string) => new Set(variants(text).map(canon).filter(Boolean));

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", æ: "ae", œ: "oe", ø: "oe", ß: "ss" };
/** é, è and ê are e. An umlaut may be typed as u or as ue, so both readings are compared. */
const READINGS = [
  (text: string) => bare(text.replace(/[æœß]/g, letter => UMLAUTS[letter])),
  (text: string) => bare(text.replace(/[äöüæœøß]/g, letter => UMLAUTS[letter])),
];
/** Letters without accents; a mark between two letters only separates words. Signs in a formula, as in f'(x) or x-2, stay. */
function bare(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/"/g, " ")
    .replace(/(\p{L})(?:['/-]|[.,;:!?]+)(?=\s|\p{L}|$)/gu, "$1 ").replace(/\s+/g, " ").trim();
}

/** Letters to change, add, drop or swap with their neighbour until two words are the same. */
function distance(a: string, b: string) {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
    }
    rows.push(row);
  }
  return rows[a.length][b.length];
}

/** Forgiven when missing or added. The French ones are not: there the article is what the card teaches. */
const ARTICLES = new Set(["der", "die", "das", "ein", "eine", "the", "to"]);
const rest = (words: string[]) => words.length > 1 && ARTICLES.has(words[0]) ? words.slice(1) : words;

const sorted = (word: string) => [...word].sort().join("");
const single = (word: string) => word.replace(/(.)\1+/gu, "$1");

/**
 * Slips of the finger in one word, Infinity when it is another word. The longer the word, the surer the slip: «Huas» can
 * only be «Haus», but «Maus» is an animal. The first letter has to fit, because Import and Export differ there.
 */
export function slips(typed: string, word: string) {
  if (typed === word) return 0;
  const size = word.length;
  if (size < 3 || Math.abs(typed.length - size) > 2 || !/^\p{L}+$/u.test(typed + word)) return Infinity;
  if (typed[0] !== word[0] && !(typed[0] === word[1] && typed[1] === word[0])) return Infinity;
  const off = distance(typed, word);
  if (size >= 5) return off <= (size < 10 ? 1 : 2) ? off : Infinity;
  return off === 1 && sorted(typed) === sorted(word) || size === 4 && single(typed) === single(word) ? 1 : Infinity;
}

/** «y a-t-il», also typed «a t'il»: here the marks only join words, they are no minus. */
const INVERSION = /(\p{L})[-' ]+t[-' ]+(?=(?:ils?|elles?|on)(?!\p{L}))/gu;
/** Single letters joined by a minus or a fraction bar: «a - b», «x/y/z», the «A/B» in «Kategorie A/B». */
const FORMULA = /(^|[^\p{L}])(\p{L}(?:\s*[-/]\s*\p{L}(?!\p{L}))+)/gu;
/** A text with its formulas written tightly, and these formulas on their own. */
function algebra(text: string) {
  const found: string[] = [];
  const tight = text.replace(INVERSION, "$1 t ").replace(FORMULA, (_, before: string, formula: string) => {
    found.push(formula.replace(/\s/g, ""));
    return before + found.at(-1);
  });
  return { tight, formulas: found.join(" ") };
}

/** How far a typed answer is from one that counts: 0 is right to the letter, below 1 only accents or gaps differ, then one for each slip. Infinity is wrong. */
export function misses(typed: string, answer: string) {
  const own = canon(typed), right = canon(answer);
  if (own === right) return 0;
  // In algebra, removing a minus or a fraction bar changes the answer. The words around it and hyphenated words stay flexible.
  const mine = algebra(own), wanted = algebra(right);
  if (mine.formulas !== wanted.formulas) return Infinity;
  return Math.min(...READINGS.map(read => {
    const a = read(mine.tight), b = read(wanted.tight);
    // Figures and signs are never a slip: 1291 is not 1292, and a + b is not a - b.
    const fixed = (text: string) => (text.match(/[^\p{L}\s]+/gu) ?? []).join(" ");
    if (!a || fixed(a) !== fixed(b)) return Infinity;
    const words = a.split(" "), goal = b.split(" ");
    if (words.join("") === goal.join("")) return 0.5;
    const each = (own: string[], right: string[]) => right.reduce((sum, word, i) => sum + slips(own[i], word), 0);
    if (words.length === goal.length) return each(words, goal);
    const [short, full] = [rest(words), rest(goal)];
    if (short.length === full.length) return 0.5 + each(short, full);
    // «lentreprise» or «Kauf vertrag»: a gap too many or too few, compared as one word.
    return slips(words.join(""), goal.join(""));
  }));
}

/** The reading of an answer that a typed one was closest to, in the spelling of the card, and by how much it missed. */
export function closest(typed: string, answer: string) {
  return variants(answer).map(text => ({ text, off: misses(typed, text) })).reduce((best, item) => item.off < best.off ? item : best);
}

/** Longest common subsequence as a table, from the end. Both texts are short: a written answer has at most 110 letters. */
function common(a: string[], b: string[]) {
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  return table;
}

export type Piece = { text: string; missed: boolean };
/**
 * The right answer in pieces, the letters missing from the typed one marked, so a slip shows at a glance.
 * Null when the two have too little in common: then marks would only be noise.
 */
export function spelling(typed: string, answer: string): Piece[] | null {
  const own = [...marks(typed.normalize("NFC").trim())], right = [...answer.normalize("NFC").trim()];
  if (!own.length || own.length > 2 * right.length + 20) return null;
  const low = (letter: string) => marks(letter.toLocaleLowerCase("de-CH"));
  const a = right.map(low), b = own.map(low);
  const table = common(a, b);
  if (3 * table[0][0] < a.length + b.length) return null;
  const pieces: Piece[] = [];
  for (let i = 0, j = 0; i < a.length;) {
    const apart = j >= b.length || a[i] !== b[j];
    if (apart && j < b.length && table[i][j + 1] >= table[i + 1][j]) { j++; continue; }
    const missed = apart && right[i] !== " ";
    const last = pieces.at(-1);
    if (last?.missed === missed) last.text += right[i];
    else pieces.push({ text: right[i], missed });
    i++;
    if (!apart) j++;
  }
  return pieces;
}
