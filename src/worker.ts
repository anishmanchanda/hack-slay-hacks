// Runs the translation models off the main thread. Text typed by the user never leaves this worker.
import createEngine from "@anylang/bergamot-wasm";
import wasmUrl from "@anylang/bergamot-wasm/wasm?url";
import { check, reword, type Result, type Rewording } from "./core/check.ts";
import { loadTranslator, type Translator } from "./core/engine.ts";
import { language } from "./core/languages.ts";

export type Request =
  | { id: number; op: "check"; lang: string; text: string; base: string }
  | { id: number; op: "reword"; lang: string; result: Result; base: string };
export type Reply = { id: number } & (
  | { kind: "loading"; fraction: number }
  | { kind: "working"; done: number; total: number }
  | { kind: "checked"; result: Result }
  | { kind: "reworded"; rewording: Rewording }
  | { kind: "error"; message: string }
);

let wasm: Promise<ArrayBuffer> | undefined;
let loaded: { lang: string; forward: Translator; backward?: Translator } | undefined;

async function get(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url.split("/").pop()} (${r.status})`);
  return r.arrayBuffer();
}

async function load(base: string, pair: string, onProgress: (f: number) => void): Promise<Translator> {
  const dir = new URL(`models/mt-${pair}/`, base).href;
  const manifest = JSON.parse(new TextDecoder().decode(await get(`${dir}manifest.json`)));
  wasm ??= get(new URL(wasmUrl, import.meta.url).href);
  const wasmBinary = await wasm.catch((e) => { wasm = undefined; throw e; });
  return loadTranslator(() => createEngine({ wasmBinary }), manifest, async (p) => new Uint8Array(await get(dir + p)), onProgress);
}

async function ready(lang: string, base: string, onProgress: (f: number) => void) {
  if (loaded?.lang === lang) return loaded;
  loaded?.forward.free();
  loaded?.backward?.free();
  loaded = undefined;
  const two = language(lang)?.back;
  const share = two ? 0.5 : 1;
  const forward = await load(base, `en-${lang}`, (f) => onProgress(f * share));
  const backward = two ? await load(base, `${lang}-en`, (f) => onProgress(0.5 + f / 2)) : undefined;
  return (loaded = { lang, forward, backward });
}

async function handle(q: Request) {
  const reply = (r: object) => postMessage({ id: q.id, ...r } as Reply);
  try {
    const m = await ready(q.lang, q.base, (fraction) => reply({ kind: "loading", fraction }));
    const translate = (t: string) => m.forward.translate(t);
    const o = {
      lang: language(q.lang),
      back: m.backward && ((t: string) => m.backward!.translate(t)),
      onStep: (done: number, total: number) => reply({ kind: "working", done, total }),
    };
    if (q.op === "check") reply({ kind: "checked", result: await check(q.text, translate, o) });
    else reply({ kind: "reworded", rewording: await reword(q.result, translate, o) });
  } catch (e) {
    reply({ kind: "error", message: e instanceof Error ? e.message : "The translation engine stopped unexpectedly" });
  }
}

// One request at a time: the engine is not re-entrant.
let queue = Promise.resolve();
onmessage = (e: MessageEvent<Request>) => { queue = queue.then(() => handle(e.data)); };
