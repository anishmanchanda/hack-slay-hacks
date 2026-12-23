// Runs the twin test over data/testset.json. Usage: node scripts/benchmark.ts [language ...]
// Each language runs in its own process, at most JOBS (default 3) at a time.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check, reword } from "../src/core/check.ts";
import { LANGUAGES, language } from "../src/core/languages.ts";
import { nodeTranslator } from "../src/core/node.ts";
import { summarise, type Raw } from "../src/core/summary.ts";

const out = new URL("../public/results/", import.meta.url);
const file = (n: string) => new URL(n, out);
const args = process.argv.slice(2);

async function runLanguage(code: string) {
  const lang = language(code);
  if (!lang) throw new Error(`Unknown language "${code}"`);
  const started = Date.now();
  const forward = await nodeTranslator(`en-${code}`);
  const backward = lang.back ? await nodeTranslator(`${code}-en`) : undefined;
  const memo = new Map<string, string>();
  const translate = (t: string) => memo.get(t) ?? (memo.set(t, forward.translate(t)), memo.get(t)!);
  const o = { lang, back: backward ? (t: string) => backward.translate(t) : undefined };
  const raw: Raw = { lang: code, items: [] };
  for (const source of JSON.parse(readFileSync(new URL("../data/testset.json", import.meta.url), "utf8")) as string[]) {
    const r = await check(source, translate, o);
    const fix = r.verdict === "clear" ? null : await reword(r, translate, o);
    raw.items.push({
      source, output: r.output, back: r.back, verdict: r.verdict, concerns: r.concerns, unchecked: r.parsed.unchecked,
      twins: r.twins.map(({ type, from, to, text, output, identical }) => ({ type, from, to, text, output, identical })),
      reword: fix && { tried: fix.attempts.length, text: fix.found?.text ?? null, output: fix.found?.output ?? null },
    });
  }
  mkdirSync(out, { recursive: true });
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
  const rows = all.flatMap((r) => r.items.flatMap((i) => i.twins.map((t) =>
    [r.lang, t.type, t.from, t.to, i.source, t.text, i.output, t.output, t.identical].map(cell).join(","))));
  writeFileSync(file("pairs.csv"), ["language,fact,from,to,english_a,english_b,translation_a,translation_b,identical", ...rows].join("\r\n") + "\r\n");
  console.table(summary.languages.map(({ byType, ...rest }) => rest));
  console.table(Object.fromEntries(Object.entries(summary.byType).map(([k, v]) => [k, `${v.identical}/${v.pairs}`])));
}
