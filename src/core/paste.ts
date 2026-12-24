// "Use another translator": the user translates our sentences elsewhere and pastes the lines back.
import { candidates, concernsFor, same, verdictOf, type Result } from "./check.ts";
import { parse, render, twins } from "./facts.ts";
import { replaceable, swapWord } from "./words.ts";
import type { Language } from "./languages.ts";

/** The original first, then one line for each changed version. */
export const sentences = (source: string): string[] => {
  const p = parse(source);
  return [source, ...twins(p).map((t) => t.text)];
};

export const lines = (pasted: string): string[] => pasted.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export function compare(source: string, pasted: string, lang?: Language): Result {
  const result = compareLines(source, lines(pasted), lang);
  if (same(result.output, source)) throw new Error("The first line is still the English instruction. Paste the translations instead");
  return result;
}

// A batch can legitimately include copied English. Preserve those outputs as evidence.
export function compareLines(source: string, got: string[], lang?: Language): Result {
  const parsed = parse(source);
  const list = twins(parsed);
  if (got.length !== list.length + 1) {
    throw new Error(`Expected ${list.length + 1} lines, one for each sentence, but found ${got.length}`);
  }
  const results = list.map((t, i) => ({ ...t, output: got[i + 1], identical: same(got[0], got[i + 1]) }));
  // Without a known language only digits can be recognised, so a number written as a word would raise a false alarm.
  const concerns = lang ? concernsFor(parsed, got[0], lang) : [];
  return { source, output: got[0], parsed, twins: results, concerns, verdict: verdictOf(results, concerns, parsed.unchecked) };
}

/** Other wordings to try when a detail was lost or looks doubtful. They are untested until the user runs them too. */
export function nextWordings(r: Result, lang?: Language): string[] {
  const trouble = new Set(r.twins.filter((t) => t.identical).map((t) => t.fact));
  for (const c of r.concerns) if (c.fact !== undefined) trouble.add(c.fact);
  const misread = lang && r.concerns.some((c) => c.kind === "word") ? replaceable(r.source, r.output, lang) : [];
  if (misread.length) return misread[0].instead!.map((_, n) => misread.reduce((t, f) => swapWord(t, f, f.instead![Math.min(n, f.instead!.length - 1)]), r.source));
  return trouble.size ? candidates(r.parsed, trouble).slice(0, 3).map((c) => render(r.parsed, c)) : [];
}
