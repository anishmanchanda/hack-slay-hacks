// The published numbers must follow from the raw files, and the raw files from the current code.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { concernsFor, same, verdictOf } from "../src/core/check.ts";
import { parse, twins } from "../src/core/facts.ts";
import { LANGUAGES } from "../src/core/languages.ts";
import { summarise, type Raw } from "../src/core/summary.ts";
import type { Manifest } from "../src/core/engine.ts";
import { EXAMPLES, MODEL_MB } from "../src/ui/data.ts";
import testset from "../data/testset.json" with { type: "json" };

const read = (n: string) => readFileSync(new URL(`../public/results/${n}`, import.meta.url), "utf8");
const raw = LANGUAGES.map((l) => JSON.parse(read(`${l.code}.json`)) as Raw);

it("summary.json is computed from the raw files", () => expect(JSON.parse(read("summary.json"))).toEqual(JSON.parse(JSON.stringify(summarise(raw)))));

it.each(raw.map((r) => [r.lang, r] as const))("%s results match the current rules", (code, r) => {
  const lang = LANGUAGES.find((l) => l.code === code);
  expect(r.items.map((i) => i.source)).toEqual(testset);
  for (const i of r.items) {
    const p = parse(i.source);
    expect(i.twins.map((t) => t.text)).toEqual(twins(p).map((t) => t.text));
    for (const t of i.twins) expect(t.identical).toBe(same(i.output, t.output));
    expect(i.verdict).toBe(verdictOf(i.twins, concernsFor(p, i.output, lang, i.back)));
  }
});

it("every pair is in the CSV", () => {
  expect(read("pairs.csv").trim().split("\r\n").length - 1).toBe(raw.flatMap((r) => r.items.flatMap((i) => i.twins)).length);
});

it("every example on the first page has a saved result", () => {
  for (const e of EXAMPLES) expect(raw.find((r) => r.lang === e.lang)!.items.some((i) => i.source === e.text), e.text).toBe(true);
});

it("the model sizes shown on the first page are right", () => {
  const mb = (pair: string) => {
    const m = JSON.parse(readFileSync(new URL(`../node_modules/@langle/mt-${pair}/manifest.json`, import.meta.url), "utf8")) as Manifest;
    return Object.values(m.files).reduce((n, f) => n + f.size, 0) / 1e6;
  };
  for (const l of LANGUAGES) {
    const real = mb(`en-${l.code}`) + (l.back ? mb(`${l.code}-en`) : 0);
    expect(Math.abs(MODEL_MB[l.code] - real), l.name).toBeLessThan(1);
  }
});
