// Scores another translator on the benchmark sentences.
//   node scripts/outside.ts sentences                              writes data/sentences.txt
//   node scripts/outside.ts add hi output.txt "Name of translator" scores its output and saves both
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { language } from "../src/core/languages.ts";
import { allSentences, scoreOutside } from "../src/core/outside.ts";
import { lines } from "../src/core/paste.ts";

const at = (p: string) => new URL(`../${p}`, import.meta.url);
const testset = JSON.parse(readFileSync(at("data/testset.json"), "utf8")) as string[];
const [op, code, path, name] = process.argv.slice(2);

if (op === "sentences") {
  const list = allSentences(testset);
  writeFileSync(at("data/sentences.txt"), list.join("\n") + "\n");
  console.log(`data/sentences.txt has ${list.length} lines`);
} else if (op === "add" && language(code) && path && name) {
  const outputs = lines(readFileSync(path, "utf8")), date = new Date().toISOString().slice(0, 10);
  scoreOutside(testset, outputs, language(code), name, date); // stops here if a line is missing
  mkdirSync(at("data/outside"), { recursive: true });
  writeFileSync(at(`data/outside/${name.toLowerCase().replace(/[^a-z\d]+/g, "-")}-${code}.json`), JSON.stringify({ translator: name, lang: code, date, outputs }, null, 1) + "\n");
} else if (op !== "summary") {
  console.error("Usage: node scripts/outside.ts sentences | add LANGUAGE FILE NAME | summary");
  process.exit(1);
}
if (op !== "sentences") {
  const files = existsSync(at("data/outside")) ? readdirSync(at("data/outside")).filter((f) => f.endsWith(".json")).sort() : [];
  const all = files.map((f) => JSON.parse(readFileSync(at(`data/outside/${f}`), "utf8")))
    .map((x) => scoreOutside(testset, x.outputs, language(x.lang), x.translator, x.date));
  writeFileSync(at("public/results/outside.json"), JSON.stringify(all, null, 1) + "\n");
  console.table(all.map(({ examples, outputs, ...r }) => r));
}
