// Writes one sheet per language for a fluent reader, and counts the answers already filled in.
// Put "yes" or "no" in the "correct" column and run this again. Answers are kept while the translation stays the same.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { LANGUAGES } from "../src/core/languages.ts";
import { fromCsv, reviewRows, tally, toCsv, type ReviewRow } from "../src/core/outside.ts";
import type { Raw } from "../src/core/summary.ts";
import { EXAMPLES } from "../src/ui/data.ts";

const at = (p: string) => new URL(`../${p}`, import.meta.url);
const HEAD = ["kind", "english", "translation", "correct", "note"] as const;
mkdirSync(at("data/review"), { recursive: true });

const totals = LANGUAGES.flatMap(({ code }) => {
  const raw = JSON.parse(readFileSync(at(`public/results/${code}.json`), "utf8")) as Raw;
  const sheet = at(`data/review/${code}.csv`);
  const old = existsSync(sheet) ? fromCsv(readFileSync(sheet, "utf8")).slice(1) : [];
  const rows = reviewRows(raw, EXAMPLES.filter((e) => e.lang === code).map((e) => e.text)).map((r): ReviewRow => {
    const was = old.find((o) => o[1] === r.english && o[2] === r.translation);
    return was ? { ...r, correct: was[3] ?? "", note: was[4] ?? "" } : r;
  });
  writeFileSync(sheet, "\ufeff" + toCsv([[...HEAD], ...rows.map((r) => HEAD.map((h) => r[h]))])); // the mark makes Excel read it as UTF-8
  return tally(code, rows);
});
writeFileSync(at("public/results/review.json"), JSON.stringify(totals, null, 1) + "\n");
console.table(totals);
