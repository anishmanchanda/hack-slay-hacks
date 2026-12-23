import type { Reply, Request } from "../worker.ts";

type Ask = Request extends infer R ? (R extends Request ? Omit<R, "id" | "base"> : never) : never;
export type Progress = Extract<Reply, { kind: "loading" | "working" }>;

let worker: Worker | undefined;
let next = 1;
const waiting = new Map<number, { onReply: (r: Reply) => void; fail: (e: Error) => void }>();

function start(): Worker {
  const w = new Worker(new URL("../worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<Reply>) => waiting.get(e.data.id)?.onReply(e.data);
  w.onerror = () => {
    for (const x of waiting.values()) x.fail(new Error("The translation engine could not start in this browser"));
    waiting.clear();
    worker = undefined;
  };
  return w;
}

export function ask<K extends "checked" | "reworded">(
  q: Ask, want: K, onProgress: (p: Progress) => void,
): Promise<Extract<Reply, { kind: K }>> {
  worker ??= start();
  const id = next++;
  return new Promise((resolve, reject) => {
    const settle = (f: () => void) => { waiting.delete(id); f(); };
    waiting.set(id, {
      fail: reject,
      onReply(r) {
        if (r.kind === "loading" || r.kind === "working") onProgress(r);
        else if (r.kind === "error") settle(() => reject(new Error(r.message)));
        else if (r.kind === want) settle(() => resolve(r as Extract<Reply, { kind: K }>));
      },
    });
    worker!.postMessage({ ...q, id, base: document.baseURI.split("#")[0] });
  });
}
