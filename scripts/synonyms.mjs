// Builds src/core/synonyms.json, groups of everyday words that can stand for each other, from WordNet 3.1.
//   npm pack wordnet-db@3.1.14 && tar xzf wordnet-db-3.1.14.tgz   (in any folder)
//   node scripts/synonyms.mjs path/to/package/dict
// A group is a WordNet synset, or a word and one derived from it ("store", "storage"). Only common words in their
// common senses are kept, so rare meanings do not hide a real change.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dict = process.argv[2], TYPE = { 1: "n", 2: "v", 3: "a", 4: "r", 5: "a" };
const count = new Map(), sense = new Map();
for (const line of readFileSync(join(dict, "index.sense"), "utf8").trim().split("\n")) {
  const [key, offset, number, n] = line.split(" "), [word, rest] = key.split("%");
  count.set(word, (count.get(word) ?? 0) + Number(n));
  sense.set(`${TYPE[rest[0]]}${offset}|${word}`, { number: Number(number), n: Number(n) });
}
const common = (id, w) => /^[a-z]{3,}$/.test(w) && count.get(w) >= 3 && (sense.get(`${id}|${w}`)?.number <= 2 || sense.get(`${id}|${w}`)?.n >= 5);
const synsets = new Map();
for (const [file, type] of [["noun", "n"], ["verb", "v"], ["adj", "a"], ["adv", "r"]]) {
  for (const line of readFileSync(join(dict, `data.${file}`), "utf8").split("\n")) {
    if (!/^\d{8} /.test(line)) continue;
    const f = line.split(" | ")[0].split(" "), n = parseInt(f[3], 16);
    const words = Array.from({ length: n }, (_, i) => f[4 + 2 * i].toLowerCase().replace(/\(.*\)$/, ""));
    const at = 4 + 2 * n, pointers = Array.from({ length: Number(f[at]) }, (_, i) => f.slice(at + 1 + 4 * i, at + 5 + 4 * i));
    synsets.set(type + f[0], { words, pointers });
  }
}
const groups = new Set();
const add = (list) => { const g = [...new Set(list)].sort(); if (g.length > 1) groups.add(g.join(" ")); };
for (const [id, { words, pointers }] of synsets) {
  add(words.filter((w) => common(id, w)));
  for (const [symbol, offset, pos, link] of pointers) {
    if (symbol !== "+") continue;
    const other = (pos === "s" ? "a" : pos) + offset, a = words[parseInt(link.slice(0, 2), 16) - 1], b = synsets.get(other)?.words[parseInt(link.slice(2), 16) - 1];
    if (a && b && common(id, a) && common(other, b)) add([a, b]);
  }
}
const list = [...groups].sort();
const inside = list.filter((g) => !list.some((h) => h !== g && h.length > g.length && g.split(" ").every((w) => h.split(" ").includes(w))));
writeFileSync(new URL("../src/core/synonyms.json", import.meta.url), JSON.stringify(inside, null, 0).replaceAll('","', '",\n"') + "\n");
console.log(`${inside.length} groups`);
