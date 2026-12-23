// Loads a Bergamot model and translates with fixed settings. The browser worker, the benchmark
// and the tests all use this file, so a result shown in one can be reproduced in the others.
import type { BergamotEmscriptenModule } from "@anylang/bergamot-wasm";

export interface Manifest {
  from: string;
  to: string;
  gemmPrecision: string;
  files: Record<string, { size: number; sha256: string; parts: { path: string; size: number }[] }>;
}

export type ReadPart = (path: string) => Promise<Uint8Array>;

export interface Translator {
  /** Translates one sentence on its own, so the result never depends on what else is in a batch. */
  translate(text: string): string;
  free(): void;
}

export type MakeEngine = () => Promise<BergamotEmscriptenModule>;

/** Greedy decoding (beam 1), no cache: the same input always gives the same output. */
export const engineConfig = (gemmPrecision: string) => `beam-size: 1
normalize: 1.0
word-penalty: 0
cpu-threads: 0
gemm-precision: ${gemmPrecision}
skip-cost: true
alignment: soft
quiet: true
quiet-translation: true
max-length-break: 128
mini-batch-words: 1024
workspace: 128
max-length-factor: 2.0
`;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function loadTranslator(
  makeEngine: MakeEngine,
  manifest: Manifest,
  readPart: ReadPart,
  onProgress: (fraction: number) => void = () => {},
): Promise<Translator> {
  // One engine per model: a second model in the same WebAssembly instance fails to load.
  const engine = await makeEngine();
  const total = Object.values(manifest.files).reduce((n, f) => n + f.size, 0);
  let done = 0;

  const load = async (name: string, alignment: number) => {
    const file = manifest.files[name];
    if (!file) throw new Error(`Model manifest has no "${name}" file`);
    const parts = await Promise.all(
      file.parts.map(async (p) => {
        const bytes = await readPart(p.path);
        done += bytes.byteLength;
        onProgress(Math.min(1, done / total));
        return bytes;
      }),
    );
    const joined = new Uint8Array(file.size);
    let at = 0;
    for (const p of parts) {
      if (at + p.byteLength > file.size) throw new Error(`"${name}" is larger than its manifest says`);
      joined.set(p, at);
      at += p.byteLength;
    }
    if (at !== file.size) throw new Error(`"${name}" is incomplete: ${at} of ${file.size} bytes`);
    // crypto.subtle only exists on https and localhost; the size check above still applies elsewhere.
    if (globalThis.crypto?.subtle) {
      const sum = hex(await crypto.subtle.digest("SHA-256", joined));
      if (sum !== file.sha256) throw new Error(`"${name}" failed its checksum`);
    }
    const memory = new engine.AlignedMemory(file.size, alignment);
    memory.getByteArrayView().set(joined);
    return memory;
  };

  const vocabNames = manifest.files.vocab ? ["vocab"] : ["srcvocab", "trgvocab"];
  const [model, lex, ...vocabMemory] = await Promise.all([
    load("model", 256),
    load("lex", 64),
    ...vocabNames.map((n) => load(n, 64)),
  ]);
  const vocabs = new engine.AlignedMemoryList();
  for (const v of vocabMemory) vocabs.push_back(v);

  const translator = new engine.TranslationModel(
    engineConfig(manifest.gemmPrecision), model, lex, vocabs, null,
  );
  const service = new engine.BlockingService({ cacheSize: 0 });

  return {
    translate(text) {
      if (!text.trim()) return "";
      const input = new engine.VectorString();
      const options = new engine.VectorResponseOptions();
      input.push_back(text);
      options.push_back({ alignment: false, html: false, qualityScores: false });
      const response = service.translate(translator, input, options);
      const out = response.get(0).getTranslatedText();
      for (const o of [response, input, options]) o.delete();
      return out;
    },
    free() {
      service.delete();
      translator.delete();
    },
  };
}
