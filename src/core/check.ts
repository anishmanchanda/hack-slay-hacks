// Compares translations of an instruction and its twins, and searches for a safer wording.
import { parse, render, toNumber, twins, type Fact, type FactType, type Parsed, type Twin } from "./facts.ts";
import { differences, lostWords } from "./back.ts";
import { garbled, replaceable, swapWord, wordProblems } from "./words.ts";
import type { Language } from "./languages.ts";

/** "partial" is "clear" with some of the instruction not covered by any rule. */
export type Verdict = "lost" | "suspect" | "partial" | "clear";
/** The translation needs another wording. A partial result found nothing wrong in what it could test. */
export const inTrouble = (v: Verdict) => v === "lost" || v === "suspect";
export type Translate = (text: string) => string | Promise<string>;

export interface TwinResult extends Twin {
  output: string;
  identical: boolean;
}

export interface Concern {
  kind: "number" | "back" | "english" | "abbr" | "word";
  type: FactType;
  detail: string;
  /** Index of the fact in the instruction, when the concern is about one. */
  fact?: number;
}

export interface Result {
  source: string;
  output: string;
  back?: string;
  parsed: Parsed;
  twins: TwinResult[];
  concerns: Concern[];
  verdict: Verdict;
}

/** The only clean-up before comparing: Unicode form and outer or repeated spaces. */
export const tidy = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
export const same = (a: string, b: string) => tidy(a) !== "" && tidy(a) === tidy(b);

/** A whole amount, so "1/2" is one number and not a 1 and a 2. */
const AMOUNT = /(?:\d+\s+)?\d+\/\d+|\d+(?:[.,]\d+)*/g;

const ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0be6, 0xff10];
export function asciiDigits(s: string): string {
  return s.replace(/\p{Nd}/gu, (c) => {
    const code = c.codePointAt(0)!;
    const zero = ZEROS.find((z) => code >= z && code < z + 10);
    return zero === undefined ? c : String(code - zero);
  }).replace(/٫/g, ".").replace(/(\d?)([½¼¾])/g, (_, d, f) => `${d ? `${d} ` : ""}${{ "½": "1/2", "¼": "1/4", "¾": "3/4" }[f as string]}`);
}

/** Is this number visible in the translation, as digits or as a known number word? */
export function showsNumber(output: string, n: number, lang?: Language): boolean {
  if (n === 1 || n === 0.5) return true; // often left out in a correct translation; the twin test covers it
  const text = asciiDigits(output);
  const found = (text.match(AMOUNT) ?? []).some((d) => {
    if (d.includes("/")) return Math.abs(toNumber(d) - n) < 0.001;
    const plain = d.replace(",", ".");
    const joined = d.replace(/[.,]/g, "");
    return Number(plain) === n || (/^\d{1,3}([.,]\d{3})+$/.test(d) && Number(joined) === n);
  });
  return found || (lang?.numbers[n] ?? []).some((w) => text.normalize("NFC").toLowerCase().includes(w.normalize("NFC")));
}

const LATIN_SCRIPT = new Set(["es", "vi"]);
const UNITS = /^(?:mg|mcg|ml|g|kg|µg|iu)$/i;

/** English words that are not also words in Spanish or Vietnamese. */
const ENGLISH = /^(?:instill|apply|swallow|chew|rinse|every|with|daily|twice|tablets|puffs?|patches|before|after|sachets?|lozenges?)$/i;

/** English left standing in the translation, such as "BID" or "q4h" in the middle of a Hindi sentence. */
export function leftInEnglish(parsed: Parsed, output: string, lang?: Language): Concern[] {
  if (!lang) return [];
  const words = [...new Set(output.match(/[A-Za-z][A-Za-z\d.-]*[A-Za-z\d]/g) ?? [])].filter((w) => !UNITS.test(w));
  const plain = (w: string) => w.toLowerCase().replace(/\./g, "");
  // Spanish and Vietnamese use the same letters, so there only an abbreviation copied unchanged counts.
  const abbreviations = new Set(parsed.facts.flatMap((f) => (f.abbr ? [plain(f.abbr)] : [])));
  const left = LATIN_SCRIPT.has(lang.code) ? words.filter((w) => abbreviations.has(plain(w)) || ENGLISH.test(w)) : words;
  return left.map((w) => {
    const fact = parsed.facts.findIndex((f) => f.text.toLowerCase().split(/[^a-z\d.-]+/).some((x) => plain(x) === plain(w)));
    return { kind: "english", type: parsed.facts[fact]?.type ?? "dose", detail: `“${w}” was left in English`, ...(fact >= 0 && { fact }) };
  });
}

/**
 * Label shorthand is flagged without looking at the translation. The models turn "2 caps" into two hats
 * and "1 tab" into a browser tab, and the back-translation then says "caps" and "tab" again.
 */
const shorthand = (parsed: Parsed): Concern[] => parsed.facts.flatMap((f, fact): Concern[] =>
  f.abbr ? [{ kind: "abbr", type: f.type, fact, detail: `“${f.abbr}” is shorthand that translators often copy or misread` }] : []);

/** "Swallow the tablet whole" can come out as a tablet computer, and the back-translation then says "tablet" again. */
const wrongWord = (text: string, output: string, lang?: Language): Concern[] =>
  [...(lang ? wordProblems(text, output, lang) : []).map((w) => w.detail), ...[garbled(output) ?? []].flat()].map((detail) => ({ kind: "word", type: "dose", detail }));

/**
 * The stricter test a new wording has to pass. Being different from its twins is not enough:
 * every number in it must survive, nothing may be left in English, words such as "puff" and "patch" must have
 * become a word known to be right, and where a reverse model exists the back-translation must show no difference.
 */
export function whyNot(source: Parsed, text: string, output: string, lang?: Language, back?: string): string | null {
  for (const n of numbersIn(text)) {
    if (!showsNumber(output, n, lang)) return `The number ${n} is missing from the translation`;
  }
  // A round trip can hide this ambiguity reported in the Chinese examples.
  if (lang?.code === "zh" && /不含食物/.test(output) && source.facts.some((f) => f.value === "without food")) {
    return "“不含食物” can describe what the tablet contains instead of when to take it";
  }
  // Both texts are checked: the wording may still say "puff", or may have replaced it with "inhalation".
  const wrong = wrongWord(text, output, lang)[0];
  const why = wrong ?? leftInEnglish(source, output, lang)[0] ?? (back === undefined ? undefined : differences(source, back, text)[0]);
  if (why) return why.detail;
  // Parts no rule covers are only listed for the original. A new wording has to bring their words back too.
  const lost = back === undefined ? undefined : lostWords(source.unchecked, back)[0];
  return lost ? `“${lost}” did not come back` : null;
}

const numbersIn = (text: string) =>
  [...new Set((text.match(AMOUNT) ?? []).map(toNumber))];

export function concernsFor(parsed: Parsed, output: string, lang?: Language, back?: string): Concern[] {
  const missing = parsed.facts.flatMap((f, fact): Concern[] =>
    f.numbers.filter((n) => !showsNumber(output, n, lang))
      .map((n) => ({ kind: "number", type: f.type, fact, detail: `The number ${n} from “${f.text}” was not found in the translation` })));
  const returned = back === undefined ? [] : differences(parsed, back).map((d): Concern =>
    ({ kind: "back", type: d.type, detail: d.detail, ...(d.fact !== undefined && { fact: d.fact }) }));
  const left = leftInEnglish(parsed, output, lang);
  // Shorthand such as "tab" is flagged as shorthand, so a missing word for it says nothing new.
  const words = parsed.facts.some((f) => f.abbr) ? [] : wrongWord(parsed.text, output, lang);
  return [...words, ...missing, ...left, ...shorthand(parsed).filter((c) => !left.some((l) => l.fact === c.fact)), ...returned];
}

export const verdictOf = (t: { identical: boolean }[], concerns: Concern[], unchecked: string[]): Verdict =>
  t.some((x) => x.identical) ? "lost" : concerns.length ? "suspect" : unchecked.length ? "partial" : "clear";

export interface CheckOptions {
  lang?: Language;
  back?: Translate;
  onStep?: (done: number, total: number) => void;
}

export async function check(source: string, translate: Translate, o: CheckOptions = {}): Promise<Result> {
  const parsed = parse(source);
  const list = twins(parsed);
  const total = list.length + 1 + (o.back ? 1 : 0);
  let done = 0;
  const step = () => o.onStep?.(++done, total);
  const output = await translate(source); step();
  const results: TwinResult[] = [];
  for (const t of list) {
    const out = await translate(t.text);
    results.push({ ...t, output: out, identical: same(output, out) });
    step();
  }
  let back: string | undefined;
  if (o.back) { back = await o.back(output); step(); }
  const concerns = concernsFor(parsed, output, o.lang, back);
  return { source, output, back, parsed, twins: results, concerns, verdict: verdictOf(results, concerns, parsed.unchecked) };
}

export interface Attempt {
  text: string;
  output: string;
  /** Why it was turned down, or null if it passed. */
  rejected: string | null;
}
export interface Rewording {
  attempts: Attempt[];
  /** `confirmed` is true only when a reverse model translated it back with no difference the rules can see. */
  found: { text: string; output: string; back?: string; confirmed: boolean; twins: TwinResult[] } | null;
}

export const MAX_ATTEMPTS = 24;

/** Wording choices to try, changing the facts in trouble first and as little else as possible. */
export function candidates(p: Parsed, trouble: Set<number>): number[][] {
  const n = p.facts.length;
  const options = (f: Fact) => f.wordings.map((_, i) => i);
  let combos: number[][] = [Array(n).fill(0)];
  p.facts.forEach((f, i) => {
    if (trouble.has(i)) combos = combos.flatMap((c) => options(f).map((w) => c.map((x, j) => (j === i ? w : x))));
  });
  const changes = (c: number[]) => c.filter(Boolean).length;
  combos.sort((a, b) => changes(a) - changes(b));
  // Then the same again with one untroubled fact reworded too, which can also free a lost one.
  const extra = combos.flatMap((c) => p.facts.flatMap((f, i) =>
    trouble.has(i) ? [] : options(f).slice(1).map((w) => c.map((x, j) => (j === i ? w : x)))));
  const seen = new Set([p.text]);
  return [...combos, ...extra].filter((c) => {
    if (p.facts.some((f, i) => f.abbr && !c[i])) return false; // shorthand is always written out
    const t = render(p, c);
    return seen.has(t) ? false : (seen.add(t), true);
  });
}

export async function reword(r: Result, translate: Translate, o: CheckOptions = {}): Promise<Rewording> {
  const trouble = new Set(r.twins.filter((t) => t.identical).map((t) => t.fact));
  for (const c of r.concerns) if (c.fact !== undefined) trouble.add(c.fact);
  const attempts: Attempt[] = [];
  // When a word was misread, as with "tablet" for a computer, every wording uses clearer English for it instead.
  const misread = o.lang && r.concerns.some((c) => c.kind === "word") ? replaceable(r.parsed.text, r.output, o.lang) : [];
  const words = misread.length ? misread[0].instead!.map((_, n) => (s: string) =>
    misread.reduce((t, f) => swapWord(t, f, f.instead![Math.min(n, f.instead!.length - 1)]), s)) : [(s: string) => s];
  const wordings = [...(misread.length ? [r.parsed.facts.map(() => 0)] : []), ...candidates(r.parsed, trouble)];
  const list = wordings.flatMap((wording) => words.map((word) => ({ wording, word }))).slice(0, MAX_ATTEMPTS);
  for (const [i, { wording, word }] of list.entries()) {
    const text = word(render(r.parsed, wording));
    const output = await translate(text);
    const back = o.back ? await o.back(output) : undefined;
    let rejected: string | null = concernsFor(r.parsed, output, o.lang).find((c) => c.kind === "number")?.detail ?? whyNot(r.parsed, text, output, o.lang, back);
    const done: TwinResult[] = [];
    if (!rejected) {
      // Facts already in trouble are tested first, so a bad wording is dropped quickly.
      const order = twins(r.parsed, wording).sort((a, b) => Number(trouble.has(b.fact)) - Number(trouble.has(a.fact)));
      for (const t of order) {
        const changed = word(t.text), out = await translate(changed);
        const identical = same(output, out);
        done.push({ ...t, text: changed, output: out, identical });
        if (identical) { rejected = `"${t.from}" and "${t.to}" still translate the same`; break; }
      }
    }
    attempts.push({ text, output, rejected });
    o.onStep?.(i + 1, list.length);
    if (!rejected) return { attempts, found: { text, output, back, confirmed: back !== undefined, twins: done } };
  }
  return { attempts, found: null };
}
