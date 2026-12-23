// Every number on the Evidence page is computed here from the raw benchmark files.
import type { Concern, Verdict } from "./check.ts";
import type { FactType } from "./facts.ts";

export interface RawTwin { type: FactType; from: string; to: string; text: string; output: string; identical: boolean }
export interface RawItem {
  source: string;
  output: string;
  back?: string;
  verdict: Verdict;
  concerns: Concern[];
  unchecked: string[];
  twins: RawTwin[];
  reword: { tried: number; text: string | null; output: string | null } | null;
}
export interface Raw { lang: string; items: RawItem[] }

export interface Count { pairs: number; identical: number }
export interface LanguageSummary extends Count {
  lang: string;
  instructions: number;
  lost: number;
  suspect: number;
  clear: number;
  /** Instructions with a lost fact for which the search found a wording that passed. */
  lostReworded: number;
  byType: Partial<Record<FactType, Count>>;
}
/** A pair of values, in either direction, across all languages. */
export interface PhraseCount extends Count { type: FactType; a: string; b: string; languages: string[] }
export interface Summary extends Count {
  instructions: number;
  checks: number;
  lost: number;
  lostReworded: number;
  languages: LanguageSummary[];
  /** Pairs of values that collided at least once, most collisions first. */
  phrases: PhraseCount[];
  byType: Partial<Record<FactType, Count>>;
}

function count(twins: RawTwin[]) {
  const byType: Partial<Record<FactType, Count>> = {};
  for (const t of twins) {
    const c = (byType[t.type] ??= { pairs: 0, identical: 0 });
    c.pairs++;
    if (t.identical) c.identical++;
  }
  return { pairs: twins.length, identical: twins.filter((t) => t.identical).length, byType };
}

function phrases(all: Raw[]): PhraseCount[] {
  const seen = new Map<string, PhraseCount>();
  for (const { lang, items } of all) for (const { twins } of items) for (const t of twins) {
    const [a, b] = [t.from.toLowerCase(), t.to.toLowerCase()].sort();
    const key = `${t.type}|${a}|${b}`;
    const c = seen.get(key) ?? { type: t.type, a, b, pairs: 0, identical: 0, languages: [] };
    c.pairs++;
    if (t.identical) { c.identical++; if (!c.languages.includes(lang)) c.languages.push(lang); }
    seen.set(key, c);
  }
  return [...seen.values()].filter((c) => c.identical).sort((x, y) => y.identical - x.identical || x.pairs - y.pairs);
}

export function summarise(all: Raw[]): Summary {
  const languages = all.map(({ lang, items }): LanguageSummary => {
    const n = (v: Verdict) => items.filter((i) => i.verdict === v).length;
    return {
      lang, instructions: items.length, ...count(items.flatMap((i) => i.twins)),
      lost: n("lost"), suspect: n("suspect"), clear: n("clear"),
      lostReworded: items.filter((i) => i.verdict === "lost" && i.reword?.text).length,
    };
  });
  const sum = (k: "lost" | "lostReworded" | "instructions") => languages.reduce((t, l) => t + l[k], 0);
  return {
    instructions: all[0]?.items.length ?? 0, checks: sum("instructions"),
    ...count(all.flatMap((r) => r.items.flatMap((i) => i.twins))),
    lost: sum("lost"), lostReworded: sum("lostReworded"), languages, phrases: phrases(all),
  };
}
