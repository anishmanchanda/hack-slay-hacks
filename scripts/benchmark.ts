// Runs the twin test over data/testset.json. Usage: node scripts/benchmark.ts [language ...]
// Each language runs in its own process, at most JOBS (default 3) at a time.
// CACHE=1 keeps translations in .cache, so that a change to the rules does not need the models again.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check, inTrouble, reword } from "../src/core/check.ts";
import { LANGUAGES, language } from "../src/core/languages.ts";
import { nodeTranslator } from "../src/core/node.ts";
import { distinctPairs, summarise, type Raw } from "../src/core/summary.ts";

const out = new URL("../public/results/", import.meta.url);
const file = (n: string) => new URL(n, out);
const args = process.argv.slice(2);

async function runLanguage(code: string) {
  const lang = language(code);
  if (!lang) throw new Error(`Unknown language "${code}"`);
  const started = Date.now();
  const forward = await nodeTranslator(`en-${code}`);
  const backward = lang.back ? await nodeTranslator(`${code}-en`) : undefined;
  const store = new URL(`../.cache/translations-${code}.json`, import.meta.url);
  const kept = process.env.CACHE && existsSync(store) ? JSON.parse(readFileSync(store, "utf8")) : { there: [], back: [] };
  const remember = (saved: [string, string][], f: (t: string) => string) => {
    const memo = new Map(saved);
    return { memo, run: (t: string) => { let v = memo.get(t); if (v === undefined) memo.set(t, (v = f(t))); return v; } };
  };
  const there = remember(kept.there, forward.translate), home = backward && remember(kept.back, backward.translate);
  const translate = there.run, memo = there.memo;
  const o = { lang, back: home?.run };
  const raw: Raw = { lang: code, items: [], labels: [], warnings: [] };
  const list = (n: string) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url), "utf8")) as string[];
  const all = [...list("testset").map((s) => [raw.items, s] as const), ...list("labels").map((s) => [raw.labels, s] as const),
    ...list("warnings").map((s) => [raw.warnings, s] as const)];
  for (const [into, source] of all) {
    const r = await check(source, translate, o);
    const fix = inTrouble(r.verdict) ? await reword(r, translate, o) : null;
    into.push({
      source, output: r.output, back: r.back, verdict: r.verdict, concerns: r.concerns, unchecked: r.parsed.unchecked,
      twins: r.twins.map(({ type, from, to, text, output, identical }) => ({ type, from, to, text, output, identical, back: home?.run(output) })),
      reword: fix && { tried: fix.attempts.length, text: fix.found?.text ?? null, output: fix.found?.output ?? null, back: fix.found?.back, confirmed: fix.found?.confirmed ?? false },
    });
  }
  mkdirSync(out, { recursive: true });
  if (process.env.CACHE) writeFileSync(store, JSON.stringify({ there: [...there.memo], back: home ? [...home.memo] : [] }));
  writeFileSync(file(`${code}.json`), JSON.stringify(raw, null, 1) + "\n");
  console.log(`${lang.name}: ${memo.size} translations in ${Math.round((Date.now() - started) / 1000)} s`);
}

if (args[0] === "--one") {
  await runLanguage(args[1]);
} else {
  const queue = args.length ? [...args] : LANGUAGES.map((l) => l.code);
  const worker = async () => {
    for (let code = queue.shift(); code; code = queue.shift()) {
      const status = await new Promise((done) =>
        spawn(process.execPath, [fileURLToPath(import.meta.url), "--one", code!], { stdio: "inherit" }).on("exit", done));
      if (status !== 0) throw new Error(`Benchmark for ${code} failed`);
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 3) }, worker));
  const all = LANGUAGES.map((l) => JSON.parse(readFileSync(file(`${l.code}.json`), "utf8")) as Raw);
  const summary = summarise(all);
  writeFileSync(file("summary.json"), JSON.stringify(summary, null, 1) + "\n");
  const cell = (v: unknown) => `"${String(v).replaceAll('"', '""')}"`;
  const rows = all.flatMap((r) => ([["plain", r.items], ["label", r.labels], ["warning", r.warnings]] as const).flatMap(([set, items]) =>
    distinctPairs(items).map(({ source, output, t }) =>
      [set, r.lang, t.type, t.from, t.to, source, t.text, output, t.output, t.identical].map(cell).join(","))));
  writeFileSync(file("pairs.csv"), ["set,language,fact,from,to,english_a,english_b,translation_a,translation_b,identical", ...rows].join("\r\n") + "\r\n");
  console.table(summary.languages.map(({ byType, reasons, ...rest }) => rest));
  console.dir({ planted: summary.planted, warnings: summary.warnings }, { depth: 4 });
  console.log({ backChecked: summary.backChecked, partial: summary.partial, ...summary.rewords, labels: { ...summary.labels, languages: undefined } });
  console.table(Object.fromEntries(Object.entries(summary.byType).map(([k, v]) => [k, `${v.identical}/${v.pairs}`])));
}
