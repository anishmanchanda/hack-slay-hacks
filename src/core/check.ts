// Compares translations of an instruction and its twins, and searches for a safer wording.
import { parse, render, toNumber, twins, type Fact, type FactType, type Parsed, type Twin } from "./facts.ts";
import type { Language } from "./languages.ts";

export type Verdict = "lost" | "suspect" | "clear";
export type Translate = (text: string) => string | Promise<string>;

export interface TwinResult extends Twin {
  output: string;
  identical: boolean;
}

export interface Concern {
  kind: "number" | "back";
  type: FactType;
  detail: string;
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

type Kind = string;
function comparable(type: FactType, value: string): { kind: Kind; value: string } | null {
  if (type === "negation" || type === "limit") return null; // too many correct ways to say it in English
  if (type === "timing") {
    if (/food/.test(value)) return { kind: "food", value };
    if (/stomach/.test(value)) return { kind: "stomach", value };
    return { kind: "part of day", value: /morning/.test(value) ? "morning" : /afternoon/.test(value) ? "afternoon" : "night" };
  }
  return { kind: type, value };
}

/** Reads a back-translation, allowing for wordings that only turn up there. */
const parseBack = (back: string) => parse(back
  .replace(/\btime:\s*(?:in the\s+)?(morning|afternoon|evening)\b/gi, "in the $1")
  .replace(/\bleft\s+(?:(eye|ear|nostril)\s+)?and\s+(?:in\s+)?(?:the\s+|your\s+)?right\s+(eye|ear|nostril)s?\b/gi, "both $2s"));

/** Facts that the back-translation states with a different value. A missing fact is not counted. */
export function backDisagrees(source: Parsed, back: string): Concern[] {
  const theirs = parseBack(back).facts.map((f) => comparable(f.type, f.value)).filter((x) => x !== null);
  const ours = source.facts.map((f) => comparable(f.type, f.value)).filter((x) => x !== null);
  return source.facts.flatMap((f): Concern[] => {
    const mine = comparable(f.type, f.value);
    if (!mine) return [];
    // A value that belongs to another part of the same instruction is not a disagreement.
    const rivals = theirs.filter((t) => t.kind === mine.kind && (t.value === mine.value || !ours.some((x) => x.kind === t.kind && x.value === t.value)));
    if (!rivals.length || rivals.some((t) => t.value === mine.value)) return [];
    return [{ kind: "back", type: f.type, detail: `"${f.text}" came back as "${rivals.map((r) => r.value).join('", "')}"` }];
  });
}

/**
 * The stricter test a new wording has to pass. Being different from its twins is not enough:
 * every number in it must survive, and where a reverse model exists it must confirm each fact.
 */
export function whyNot(source: Parsed, text: string, output: string, lang?: Language, back?: string): string | null {
  for (const n of numbersIn(text)) {
    if (!showsNumber(output, n, lang)) return `The number ${n} is missing from the translation`;
  }
  if (back === undefined) return null;
  const theirs = parseBack(back).facts.map((f) => comparable(f.type, f.value)).filter((x) => x !== null);
  for (const f of source.facts) {
    const mine = comparable(f.type, f.value);
    if (mine && !theirs.some((t) => t.kind === mine.kind && t.value === mine.value)) {
      return `Translating back did not confirm "${f.text}": "${back}"`;
    }
  }
  return null;
}

const numbersIn = (text: string) =>
  [...new Set((text.match(AMOUNT) ?? []).map(toNumber))];

export function concernsFor(parsed: Parsed, output: string, lang?: Language, back?: string): Concern[] {
  const missing = parsed.facts.flatMap((f): Concern[] =>
    f.numbers.filter((n) => !showsNumber(output, n, lang))
      .map((n) => ({ kind: "number", type: f.type, detail: `The number ${n} from "${f.text}" was not found in the translation` })));
  return [...missing, ...(back ? backDisagrees(parsed, back) : [])];
}

export const verdictOf = (t: { identical: boolean }[], concerns: Concern[]): Verdict =>
  t.some((x) => x.identical) ? "lost" : concerns.length ? "suspect" : "clear";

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
  return { source, output, back, parsed, twins: results, concerns, verdict: verdictOf(results, concerns) };
}

export interface Attempt {
  text: string;
  output: string;
  /** Why it was turned down, or null if it passed. */
  rejected: string | null;
}
export interface Rewording {
  attempts: Attempt[];
  found: { text: string; output: string; back?: string; twins: TwinResult[] } | null;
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
    const t = render(p, c);
    return seen.has(t) ? false : (seen.add(t), true);
  });
}

export async function reword(r: Result, translate: Translate, o: CheckOptions = {}): Promise<Rewording> {
  const trouble = new Set(r.twins.filter((t) => t.identical).map((t) => t.fact));
  r.parsed.facts.forEach((f, i) => {
    if (r.concerns.some((c) => c.detail.includes(`"${f.text}"`))) trouble.add(i);
  });
  const attempts: Attempt[] = [];
  const list = candidates(r.parsed, trouble).slice(0, MAX_ATTEMPTS);
  for (const [i, wording] of list.entries()) {
    const text = render(r.parsed, wording);
    const output = await translate(text);
    const back = o.back ? await o.back(output) : undefined;
    let rejected: string | null = concernsFor(r.parsed, output, o.lang)[0]?.detail ?? whyNot(r.parsed, text, output, o.lang, back);
    const done: TwinResult[] = [];
    if (!rejected) {
      // Facts already in trouble are tested first, so a bad wording is dropped quickly.
      const order = twins(r.parsed, wording).sort((a, b) => Number(trouble.has(b.fact)) - Number(trouble.has(a.fact)));
      for (const t of order) {
        const out = await translate(t.text);
        const identical = same(output, out);
        done.push({ ...t, output: out, identical });
        if (identical) { rejected = `"${t.from}" and "${t.to}" still translate the same`; break; }
      }
    }
    attempts.push({ text, output, rejected });
    o.onStep?.(i + 1, list.length);
    if (!rejected) return { attempts, found: { text, output, back, twins: done } };
  }
  return { attempts, found: null };
}
