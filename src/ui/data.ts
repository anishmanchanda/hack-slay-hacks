import { parse, twins } from "../core/facts.ts";
import type { Result } from "../core/check.ts";
import type { Outside, Review } from "../core/outside.ts";
import type { UnseenScore } from "../core/unseen.ts";
import type { Raw, RawItem, Summary } from "../core/summary.ts";

const cache = new Map<string, Promise<unknown>>();
function getJson<T>(name: string): Promise<T> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`results/${name}`).then((r) => {
      if (!r.ok) throw new Error(`Could not load the saved results (${r.status})`);
      return r.json();
    });
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p as Promise<T>;
}
export const loadRaw = (lang: string) => getJson<Raw>(`${lang}.json`);
export const savedItem = (raw: Raw, text: string) => [...raw.items, ...raw.labels, ...raw.warnings].find((i) => i.source === text);
export const loadOutside = () => getJson<Outside[]>("outside.json");
export const loadReview = () => getJson<Review[]>("review.json");
export const loadUnseen = () => getJson<UnseenScore>("unseen.json");
export const loadSummary = () => getJson<Summary>("summary.json");

/** Turns a saved benchmark item back into a full result, using the saved translations. */
export function savedResult(item: RawItem): Result {
  const parsed = parse(item.source);
  const saved = new Map(item.twins.map((t) => [t.text, t]));
  return {
    source: item.source, output: item.output, back: item.back, parsed, concerns: item.concerns, verdict: item.verdict,
    twins: twins(parsed).flatMap((t) => {
      const s = saved.get(t.text);
      return s ? [{ ...t, output: s.output, identical: s.identical }] : [];
    }),
  };
}

/** Examples all come from the benchmark sets, so each has a saved result. */
export const EXAMPLES: { lang: string; text: string; label: string }[] = [
  { lang: "vi", text: "Take one tablet every other day for 7 days.", label: "Every other day, Vietnamese" },
  { lang: "zh", text: "Take one tablet twice a week without food.", label: "Twice a week, Chinese" },
  { lang: "zh", text: "Give 5 ml every 6 hours without food.", label: "5 ml without food, Chinese" },
  { lang: "zh", text: "Swallow the tablet whole.", label: "Swallow whole, Chinese" },
  { lang: "zh", text: "Use at most 2 patches a week.", label: "Skin patch, Chinese" },
  { lang: "hi", text: "Call your doctor if the fever lasts more than 3 days.", label: "Call your doctor, Hindi" },
  { lang: "es", text: "Take 2 tabs QID.", label: "Label shorthand, Spanish" },
  { lang: "ar", text: "Take 2 capsules 30 minutes before food.", label: "2 capsules, Arabic" },
  { lang: "hi", text: "Give half a teaspoon at bedtime.", label: "Teaspoon, Hindi" },
  { lang: "es", text: "Do not take more than 6 capsules in 24 hours.", label: "Daily maximum, Spanish" },
];

/** Download size of each language's models, including the reverse model where there is one. */
export const MODEL_MB: Record<string, number> = { hi: 22, bn: 21, ta: 35, ur: 36, vi: 37, es: 74, ar: 73, zh: 105 };
