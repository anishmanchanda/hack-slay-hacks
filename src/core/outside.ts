// Results that people bring in: another translator's output, and fluent readers' answers.
import { compareLines, sentences as sourceLines } from "./paste.ts";
import { inTrouble } from "./check.ts";
import { parse, twins } from "./facts.ts";
import type { Language } from "./languages.ts";
import type { Raw } from "./summary.ts";

/** Every sentence of the benchmark, once each: the instructions and their twins. */
export const allSentences = (instructions: string[]): string[] =>
  [...new Set(instructions.flatMap((s) => [s, ...twins(parse(s)).map((t) => t.text)]))];

export interface Outside {
  translator: string;
  lang: string;
  /** The day the translations were made, because online translators change. */
  date: string;
  instructions: number;
  pairs: number;
  identical: number;
  lost: number;
  suspect: number;
  outputs: string[];
  noHan?: number;
  missingNumber: number;
  /** The identical pairs, so that each one can be read. */
  examples: { a: string; b: string; output: string }[];
}

/** Scores another translator with the same rules. There is no back-translation, so only the first two tests apply. */
export function scoreOutside(instructions: string[], outputs: string[], lang: Language | undefined, translator: string, date: string): Outside {
  const sentences = allSentences(instructions);
  if (outputs.length !== sentences.length) throw new Error(`Expected ${sentences.length} lines, one for each sentence, but found ${outputs.length}`);
  const out = new Map(sentences.map((s, i) => [s, outputs[i]]));
  if (outputs.some((s) => !s.trim())) throw new Error("Empty response in benchmark");
  const r: Outside = {
    translator, lang: lang?.code ?? "", date, instructions: instructions.length,
    pairs: 0, identical: 0, lost: 0, suspect: 0, examples: [], outputs, missingNumber: 0,
    ...(lang?.code === "zh" && { noHan: outputs.filter((s) => !/\p{Script=Han}/u.test(s)).length }),
  };
  const seen = new Set<string>();
  for (const s of instructions) {
    const result = compareLines(s, sourceLines(s).map((line) => out.get(line)!), lang);
    const fresh = result.twins.filter((t) => { // the same two sentences count once
      const key = [s, t.text].sort().join("\n");
      return seen.has(key) ? false : (seen.add(key), true);
    });
    r.pairs += fresh.length;
    for (const t of fresh.filter((x) => x.identical)) {
      r.identical++;
      r.examples.push({ a: s, b: t.text, output: result.output });
    }
    if (result.concerns.some((c) => c.kind === "number")) r.missingNumber++;
    if (inTrouble(result.verdict)) r[result.verdict as "lost" | "suspect"]++;
  }
  return r;
}

export type Kind = "flagged" | "first page" | "rewording";
export const KINDS: Kind[] = ["flagged", "first page", "rewording"];
export interface ReviewRow { kind: Kind; english: string; translation: string; correct: string; note: string }
export interface Review { lang: string; kind: Kind; listed: number; read: number; correct: number }

/**
 * What a fluent reader should check: every translation the back-translation check flagged, the first-page examples
 * and every rewording the tool offered. A flagged translation that the reader calls correct is a false alarm.
 */
export function reviewRows(raw: Raw, featured: string[]): ReviewRow[] {
  const all = [...raw.items, ...raw.labels, ...raw.warnings];
  const row = (kind: Kind, english: string, translation: string): ReviewRow => ({ kind, english, translation, correct: "", note: "" });
  const rows = [
    ...all.filter((i) => i.concerns.some((c) => c.kind === "back")).map((i) => row("flagged", i.source, i.output)),
    ...all.filter((i) => featured.includes(i.source)).map((i) => row("first page", i.source, i.output)),
    ...all.flatMap((i) => (i.reword?.text ? [row("rewording", i.reword.text, i.reword.output!)] : [])),
  ];
  return rows.filter((r, i) => rows.findIndex((x) => x.english === r.english && x.translation === r.translation) === i);
}

export function tally(lang: string, rows: ReviewRow[]): Review[] {
  return KINDS.map((kind) => {
    const own = rows.filter((r) => r.kind === kind), said = (w: string) => own.filter((r) => r.correct.trim().toLowerCase() === w).length;
    return { lang, kind, listed: own.length, read: said("yes") + said("no"), correct: said("yes") };
  });
}

const cell = (v: string) => `"${v.replaceAll('"', '""')}"`;
export const toCsv = (rows: string[][]) => `${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
export function fromCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  for (const m of text.replace(/^\ufeff/, "").matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    if (m[0] === "" && m.index >= text.replace(/^\ufeff/, "").length) break;
    rows.at(-1)!.push(m[1]?.replaceAll('""', '"') ?? m[2]);
    if (m[3] !== ",") rows.push([]);
  }
  return rows.filter((r) => r.length > 1);
}
