// Measures the back-translation check on data/unseen.json, a set written after the last change to its rules.
//   node scripts/unseen.ts translate   runs the models and writes data/unseen/translations.json
//   node scripts/unseen.ts             compares the flags with data/unseen/labels.json
// The labels say whether the English that came back means the same as the English that went in.
// Whoever writes them must not look at the flags first, so "translate" does not print any.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { LANGUAGES } from "../src/core/languages.ts";
import { nodeTranslator } from "../src/core/node.ts";
import { scoreUnseen, type Label, type Returned } from "../src/core/unseen.ts";

const at = (p: string) => new URL(`../${p}`, import.meta.url);
const read = <T>(p: string) => JSON.parse(readFileSync(at(p), "utf8")) as T;
const write = (p: string, v: unknown) => writeFileSync(at(p), JSON.stringify(v, null, 1) + "\n");

if (process.argv[2] === "translate") {
  const sources = read<string[]>("data/unseen.json");
  mkdirSync(at("data/unseen"), { recursive: true });
  const rows = await Promise.all(LANGUAGES.filter((l) => l.back).map(async ({ code }) => {
    const [there, home] = await Promise.all([nodeTranslator(`en-${code}`), nodeTranslator(`${code}-en`)]);
    return sources.map((source): Returned => { const output = there.translate(source); return { lang: code, source, output, back: home.translate(output) }; });
  }));
  write("data/unseen/translations.json", rows.flat());
  rows.flat().forEach((r, i) => console.log(`${i} ${r.lang} | ${r.source} | ${r.back}`));
} else {
  const score = scoreUnseen(read<Returned[]>("data/unseen/translations.json"), read<{ judge: string; labels: Label[] }>("data/unseen/labels.json"));
  write("public/results/unseen.json", score);
  console.table(score.rows.filter((r) => r.flagged || !r.same).map(({ source, back, same, flagged }) => ({ source, back, same, flagged })));
  console.log({ ...score, rows: score.rows.length });
}
