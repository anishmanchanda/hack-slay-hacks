// Every number on the Evidence page is computed here from the raw benchmark files.
import type { Concern, Verdict } from "./check.ts";
import { differences } from "./back.ts";
import { parse, type FactType } from "./facts.ts";

/** `back` is the changed version's translation, translated back. It is there for languages with a reverse model. */
export interface RawTwin { type: FactType; from: string; to: string; text: string; output: string; identical: boolean; back?: string }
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
export interface Raw { lang: string; items: RawItem[]; labels: RawItem[]; warnings: RawItem[] }

/**
 * Each pair of English sentences once per language. Two instructions can be each other's changed version
 * ("once a day" and "twice a day"), and that is one pair, not two.
 */
export function distinctPairs(items: RawItem[]): { source: string; output: string; t: RawTwin }[] {
  const seen = new Set<string>();
  return items.flatMap((i) => i.twins.flatMap((t) => {
    const key = [i.source, t.text].sort().join("\n");
    return seen.has(key) ? [] : (seen.add(key), [{ source: i.source, output: i.output, t }]);
  }));
}

export interface Count { pairs: number; identical: number }
export interface LanguageSummary extends Count {
  lang: string;
  instructions: number;
  lost: number;
  suspect: number;
  partial: number;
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
/** Instructions in languages with a reverse model, and how many the back-translation check flagged. */
export interface BackCheck { checks: number; flagged: number; flaggedNotLost: number }
/**
 * How often the back-translation check notices a planted error. The translation of a changed version is a wrong
 * translation of the original by construction. Only originals that raise no flag themselves are used, and only
 * changed versions whose translation differs, so a flag comes from the change.
 */
export interface Planted { planted: number; caught: number; byType: Partial<Record<FactType, { planted: number; caught: number }>> }
export interface SetSummary extends Count {
  instructions: number; checks: number; lost: number; suspect: number; partial: number; clear: number;
  backChecked: BackCheck; rewords: Rewords;
  languages: { lang: string; pairs: number; identical: number; lost: number; suspect: number; partial: number; clear: number }[];
}
export interface LabelSummary extends Count {
  instructions: number;
  checks: number;
  lost: number;
  suspect: number;
  partial: number;
  clear: number;
  /** Instructions written with shorthand, such as "tab" or "BID". All of these are marked Suspect by rule. */
  shorthand: number;
  /** Translations that still had an English abbreviation or word in them. */
  leftInEnglish: number;
  rewords: Rewords;
  languages: { lang: string; lost: number; suspect: number; partial: number; clear: number; leftInEnglish: number }[];
}
export interface Summary extends Count {
  instructions: number;
  checks: number;
  lost: number;
  suspect: number;
  partial: number;
  clear: number;
  backChecked: BackCheck;
  planted: Planted;
  rewords: Rewords;
  /** Warnings and stop-if sentences, written after the word lists of the back-translation check were fixed. */
  warnings: SetSummary;
  labels: LabelSummary;
  languages: LanguageSummary[];
  /** Pairs of values that collided at least once, most collisions first. */
  phrases: PhraseCount[];
  byType: Partial<Record<FactType, Count>>;
}

function count(all: Raw[], pick: (r: Raw) => RawItem[]) {
  const twins = all.flatMap((r) => distinctPairs(pick(r)).map((p) => p.t));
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
  for (const { lang, items } of all) for (const { t } of distinctPairs(items)) {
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
  return { lost: n("lost"), suspect: n("suspect"), partial: n("partial"), clear: n("clear") };
};
function rewords(items: RawItem[]): Rewords {
  const all = items.flatMap((i) => (i.reword ? [i.reword] : []));
  return {
    needed: all.length, confirmed: all.filter((r) => r.text && r.confirmed).length,
    unconfirmed: all.filter((r) => r.text && !r.confirmed).length, declined: all.filter((r) => !r.text).length,
  };
}

function backChecked(items: RawItem[]): BackCheck {
  const checked = items.filter((i) => i.back !== undefined), flagged = checked.filter((i) => has(i, "back"));
  return { checks: checked.length, flagged: flagged.length, flaggedNotLost: flagged.filter((i) => i.verdict !== "lost").length };
}

function planted(items: RawItem[]): Planted {
  const out: Planted = { planted: 0, caught: 0, byType: {} };
  for (const i of items) {
    if (i.back === undefined || has(i, "back")) continue;
    const source = parse(i.source);
    for (const t of i.twins) {
      if (t.identical || t.back === undefined) continue;
      const c = (out.byType[t.type] ??= { planted: 0, caught: 0 }), hit = differences(source, t.back).length > 0;
      out.planted++; c.planted++;
      if (hit) { out.caught++; c.caught++; }
    }
  }
  return out;
}

function summariseSet(all: Raw[], pick: (r: Raw) => RawItem[]): SetSummary {
  const items = all.flatMap(pick), { byType: _, ...total } = count(all, pick);
  return {
    instructions: all[0] ? pick(all[0]).length : 0, checks: items.length, ...total, ...verdicts(items),
    backChecked: backChecked(items), rewords: rewords(items),
    languages: all.map((r) => { const { byType: _, ...c } = count([r], pick); return { lang: r.lang, ...c, ...verdicts(pick(r)) }; }),
  };
}

export function summarise(all: Raw[]): Summary {
  const items = all.flatMap((r) => r.items), labels = all.flatMap((r) => r.labels);
  const { byType: _, ...labelCount } = count(all, (r) => r.labels);
  return {
    instructions: all[0]?.items.length ?? 0, checks: items.length,
    ...count(all, (r) => r.items), ...verdicts(items),
    backChecked: backChecked(items),
    planted: planted(items),
    rewords: rewords(items),
    warnings: summariseSet(all, (r) => r.warnings),
    labels: {
      instructions: all[0]?.labels.length ?? 0, checks: labels.length, ...labelCount, ...verdicts(labels),
      shorthand: labels.filter((i) => has(i, "abbr") || has(i, "english")).length,
      leftInEnglish: labels.filter((i) => has(i, "english")).length, rewords: rewords(labels),
      languages: all.map((r) => ({ lang: r.lang, ...verdicts(r.labels), leftInEnglish: r.labels.filter((i) => has(i, "english")).length })),
    },
    languages: all.map((r) => [r, r.items] as const).map(([r, own]): LanguageSummary => ({
      lang: r.lang, instructions: own.length, ...count([r], () => own), ...verdicts(own),
      reasons: { word: own.filter((i) => has(i, "word")).length, number: own.filter((i) => has(i, "number")).length, back: own.filter((i) => has(i, "back")).length, english: own.filter((i) => has(i, "english")).length, abbr: own.filter((i) => has(i, "abbr")).length },
    })),
    phrases: phrases(all),
  };
}
