// Loads models from node_modules for the benchmark and tests.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import createEngine from "@anylang/bergamot-wasm";
import { loadTranslator, type Translator } from "./engine.ts";

const require = createRequire(import.meta.url);
const wasm = readFile(require.resolve("@anylang/bergamot-wasm/wasm"));

export async function nodeTranslator(pair: string): Promise<Translator> {
  const dir = dirname(require.resolve(`@langle/mt-${pair}/manifest.json`));
  const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  return loadTranslator(
    async () => createEngine({ wasmBinary: (await wasm) as never }),
    manifest,
    (p) => readFile(join(dir, p)),
  );
}
