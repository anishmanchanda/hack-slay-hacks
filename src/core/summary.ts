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
  reword: { tried: number; text: string | null; output: string | null; back?: string; confirmed: boolean } | null;
}
/** `labels` holds the label-style instructions, which are counted separately. */
export interface Raw { lang: string; items: RawItem[]; labels: RawItem[] }

export interface Count { pairs: number; identical: number }
export interface LanguageSummary extends Count {
  lang: string;
  instructions: number;
  lost: number;
  suspect: number;
  clear: number;
  /** Instructions with each reason for concern. One instruction can have several. */
  reasons: Record<Concern["kind"], number>;
  byType: Partial<Record<FactType, Count>>;
}
/** A pair of values, in either direction, across all languages. */
export interface PhraseCount extends Count { type: FactType; a: string; b: string; languages: string[] }
/** What the reword search did for instructions whose first translation was Lost or Suspect. */
export interface Rewords {
  needed: number;
  /** Twins differ, numbers survive, and a reverse model gave the same meaning back. */
  confirmed: number;
  /** Twins differ and numbers survive, but no reverse model exists, so nothing checked the meaning. */
  unconfirmed: number;
  declined: number;
}
export interface LabelSummary extends Count {
  instructions: number;
  checks: number;
  lost: number;
  suspect: number;
  clear: number;
  /** Instructions written with shorthand, such as "tab" or "BID". All of these are marked Suspect by rule. */
  shorthand: number;
  /** Translations that still had an English abbreviation or word in them. */
  leftInEnglish: number;
  rewords: Rewords;
  languages: { lang: string; lost: number; suspect: number; clear: number; leftInEnglish: number }[];
}
export interface Summary extends Count {
  instructions: number;
  checks: number;
  lost: number;
  suspect: number;
  clear: number;
  /** Suspect instructions in languages with a reverse model, out of the instructions checked there. */
  backChecked: { checks: number; flagged: number; flaggedNotLost: number };
  rewords: Rewords;
  labels: LabelSummary;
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

const has = (i: RawItem, kind: Concern["kind"]) => i.concerns.some((c) => c.kind === kind);
const verdicts = (items: RawItem[]) => {
  const n = (v: Verdict) => items.filter((i) => i.verdict === v).length;
  return { lost: n("lost"), suspect: n("suspect"), clear: n("clear") };
};
function rewords(items: RawItem[]): Rewords {
  const all = items.flatMap((i) => (i.reword ? [i.reword] : []));
  return {
    needed: all.length, confirmed: all.filter((r) => r.text && r.confirmed).length,
    unconfirmed: all.filter((r) => r.text && !r.confirmed).length, declined: all.filter((r) => !r.text).length,
  };
}

export function summarise(all: Raw[]): Summary {
  const items = all.flatMap((r) => r.items), labels = all.flatMap((r) => r.labels);
  const withBack = items.filter((i) => i.back !== undefined);
  const { byType: _, ...labelCount } = count(labels.flatMap((i) => i.twins));
  return {
    instructions: all[0]?.items.length ?? 0, checks: items.length,
    ...count(items.flatMap((i) => i.twins)), ...verdicts(items),
    backChecked: {
      checks: withBack.length, flagged: withBack.filter((i) => has(i, "back")).length,
      flaggedNotLost: withBack.filter((i) => has(i, "back") && i.verdict !== "lost").length,
    },
    rewords: rewords(items),
    labels: {
      instructions: all[0]?.labels.length ?? 0, checks: labels.length, ...labelCount, ...verdicts(labels),
      shorthand: labels.filter((i) => has(i, "abbr") || has(i, "english")).length,
      leftInEnglish: labels.filter((i) => has(i, "english")).length, rewords: rewords(labels),
      languages: all.map((r) => ({ lang: r.lang, ...verdicts(r.labels), leftInEnglish: r.labels.filter((i) => has(i, "english")).length })),
    },
    languages: all.map(({ lang, items: own }): LanguageSummary => ({
      lang, instructions: own.length, ...count(own.flatMap((i) => i.twins)), ...verdicts(own),
      reasons: { number: own.filter((i) => has(i, "number")).length, back: own.filter((i) => has(i, "back")).length, english: own.filter((i) => has(i, "english")).length, abbr: own.filter((i) => has(i, "abbr")).length },
    })),
    phrases: phrases(all),
  };
}
