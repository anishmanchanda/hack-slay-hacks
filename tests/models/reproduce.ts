// Runs the real models and checks that they still give the saved translations.
// The languages are split over several test files so that they run at the same time.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Lang } from "../../src/core/languages.ts";
import { nodeTranslator } from "../../src/core/node.ts";
import type { Raw } from "../../src/core/summary.ts";

export const TESTED: Lang[][] = [["hi", "zh"], ["bn", "vi"], ["ta", "ar"], ["ur", "es"]];

export const reproduce = (codes: Lang[]) => it.each(codes)("%s: every lost pair is reproduced", async (code) => {
  const raw = JSON.parse(readFileSync(new URL(`../../public/results/${code}.json`, import.meta.url), "utf8")) as Raw;
  const t = await nodeTranslator(`en-${code}`);
  const lost = raw.items.filter((i) => i.verdict === "lost");
  for (const i of [...lost, ...[...raw.items, ...raw.labels, ...raw.warnings].filter((_, n) => n % 20 === 0)]) {
    expect(t.translate(i.source)).toBe(i.output);
    for (const x of i.twins.filter((x) => x.identical)) expect(t.translate(x.text)).toBe(i.output);
  }
  t.free();
}, 120_000);
