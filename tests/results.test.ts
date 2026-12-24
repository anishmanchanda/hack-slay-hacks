// The published numbers must follow from the raw files, and the raw files from the current code.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { concernsFor, same, verdictOf } from "../src/core/check.ts";
import { parse, twins } from "../src/core/facts.ts";
import { LANGUAGES } from "../src/core/languages.ts";
import { summarise, type Raw } from "../src/core/summary.ts";
import { allSentences, fromCsv, reviewRows, scoreOutside, tally, toCsv } from "../src/core/outside.ts";
import type { Manifest } from "../src/core/engine.ts";
import { EXAMPLES, MODEL_MB, savedItem } from "../src/ui/data.ts";
import labels from "../data/labels.json" with { type: "json" };
import testset from "../data/testset.json" with { type: "json" };

const read = (n: string) => readFileSync(new URL(`../public/results/${n}`, import.meta.url), "utf8");
const data = (n: string) => readFileSync(new URL(`../data/${n}`, import.meta.url), "utf8");
const raw = LANGUAGES.map((l) => JSON.parse(read(`${l.code}.json`)) as Raw);

it("summary.json is computed from the raw files", () => expect(JSON.parse(read("summary.json"))).toEqual(JSON.parse(JSON.stringify(summarise(raw)))));

it.each(raw.map((r) => [r.lang, r] as const))("%s results match the current rules", (code, r) => {
  const lang = LANGUAGES.find((l) => l.code === code);
  expect(r.items.map((i) => i.source)).toEqual(testset);
  expect(r.labels.map((i) => i.source)).toEqual(labels);
  for (const i of [...r.items, ...r.labels]) {
    const p = parse(i.source);
    expect(i.twins.map((t) => t.text)).toEqual(twins(p).map((t) => t.text));
    for (const t of i.twins) expect(t.identical).toBe(same(i.output, t.output));
    expect(i.concerns).toEqual(concernsFor(p, i.output, lang, i.back));
    expect(i.verdict).toBe(verdictOf(i.twins, concernsFor(p, i.output, lang, i.back)));
  }
});

it("every pair is in the CSV", () => {
  expect(read("pairs.csv").trim().split("\r\n").length - 1).toBe(raw.flatMap((r) => [...r.items, ...r.labels].flatMap((i) => i.twins)).length);
});

it("every example on the first page has a saved result", () => {
  for (const e of EXAMPLES) expect(savedItem(raw.find((r) => r.lang === e.lang)!, e.text), e.text).toBeDefined();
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

it("every offered wording writes shorthand out in full", () => {
  for (const r of raw) for (const i of [...r.items, ...r.labels]) {
    if (i.reword?.text) expect(parse(i.reword.text).facts.filter((f) => f.abbr), i.reword.text).toEqual([]);
  }
});

describe("results that people bring in", () => {
  it("scoring the saved translations as an outside translator gives the published counts", () => {
    for (const r of raw) {
      const known = new Map(r.items.flatMap((i) => [[i.source, i.output] as const, ...i.twins.map((t) => [t.text, t.output] as const)]));
      const o = scoreOutside(testset, allSentences(testset).map((s) => known.get(s)!), undefined, "test", "2026-01-01");
      const pairs = r.items.flatMap((i) => i.twins);
      expect([o.pairs, o.identical, o.lost]).toEqual([pairs.length, pairs.filter((t) => t.identical).length, r.items.filter((i) => i.verdict === "lost").length]);
    }
  });
  it("reproduces the independent Qwen scores from raw responses", () => {
    const run = JSON.parse(data("outside/qwen3-0-6b-q4-k-m-zh.json"));
    const r = scoreOutside(testset, run.outputs, LANGUAGES.find(l => l.code === run.lang), run.translator, run.date);
    expect(JSON.parse(read("outside.json"))).toContainEqual(r);
    expect(r.noHan).toBe(run.outputs.filter((line: string) => !/[一-鿿]/u.test(line)).length);
    expect(r.examples.length).toBe(r.identical);
    expect(r.pairs).toBe(raw.find(x => x.lang === "zh")!.items.flatMap(i => i.twins).length);
  });
  it("does not count unfinished review notes as judgements", () => {
    const rows = ["not reviewed", "yet to read", "YES", "No"].map(correct => ({
      kind: "rewording" as const, english: "", translation: "", correct, note: "",
    }));
    expect(tally("zh", rows)[1]).toMatchObject({ listed: 4, read: 2, correct: 1 });
  });
  it("refuses output with a missing line", () => expect(() => scoreOutside(testset, ["x"], undefined, "test", "")).toThrow("but found 1"));
  it("data/sentences.txt is the current list", () => expect(data("sentences.txt")).toBe(`${allSentences(testset).join("\n")}\n`));
  it("reads back the CSV it writes", () => {
    const rows = [["a", 'say "hi", twice'], ["", "दो\nलाइन"], ["x", ""]];
    expect(fromCsv(`\ufeff${toCsv(rows)}`)).toEqual(rows);
  });
  it("the review sheets and their counts are current", () => {
    const totals = raw.flatMap((r) => {
      const sheet = fromCsv(data(`review/${r.lang}.csv`)).slice(1);
      const want = reviewRows(r, EXAMPLES.filter((e) => e.lang === r.lang).map((e) => e.text));
      expect(sheet.map((x) => x.slice(0, 3))).toEqual(want.map((w) => [w.kind, w.english, w.translation]));
      return tally(r.lang, want.map((w, i) => ({ ...w, correct: sheet[i][3] })));
    });
    expect(JSON.parse(read("review.json"))).toEqual(totals);
  });
});
