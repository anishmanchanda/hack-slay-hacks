import { useState } from "react";
import testset from "../../data/testset.json";
import { allSentences, scoreOutside, type Outside } from "../core/outside.ts";
import { lines } from "../core/paste.ts";
import { LANGUAGES, language } from "../core/languages.ts";
import { loadOutside } from "./data.ts";
import { problem } from "./parts.tsx";

const inputs = allSentences(testset);
/** Online translators limit the length of one paste. Google Translate takes 5,000 characters. */
const PART = 4800;
const parts = inputs.reduce<string[][]>((all, s) => {
  const last = all.at(-1);
  if (last && last.join("\n").length + 1 + s.length <= PART) last.push(s); else all.push([s]);
  return all;
}, []);
const percent = (n: number, total: number) => (100 * n / total).toFixed(1) + "%";
const download = (rows: string[]) => "data:text/plain;charset=utf-8," + encodeURIComponent(rows.join("\n") + "\n");

export function BatchResult({ result: r }: { result: Outside }) {
  return <section className="result batch">
    <h3>{r.translator} · English to {language(r.lang)?.name} {r.date && "· " + r.date}</h3>
    <p><strong>{r.identical} of {r.pairs} pairs collided ({percent(r.identical, r.pairs)}).</strong>{" "}
      Across {r.instructions} original instructions, {r.lost} were Lost and {r.suspect} were Suspect.</p>
    {r.noHan !== undefined && <p><strong>{r.noHan} of {r.outputs.length} responses contained no Chinese characters ({percent(r.noHan, r.outputs.length)}).</strong>{" "}
      This counts missing Chinese script across all unique lines, including twins. These responses still count in the collision test.</p>}
    <p>The number check flagged {r.missingNumber} of {r.instructions} originals ({percent(r.missingNumber, r.instructions)}).
      Flags can overlap with collisions or be false alarms. No reverse translation or human accuracy score is available here.</p>
    <div className="row">
      <a download="english.txt" href={download(inputs)}>English inputs</a>
      <a download={r.lang + "-responses.txt"} href={download(r.outputs)}>All responses</a>
    </div>
    {r.examples.length > 0 && <details>
      <summary>Inspect {r.identical} identical pairs</summary>
      <ol>{r.examples.map(({a,b,output},i) => <li key={i}>{a}<br/>{b}<br/><strong lang={r.lang} dir="auto">{output}</strong></li>)}</ol>
    </details>}
  </section>;
}

export function Batch() {
  const [code, setCode] = useState("zh");
  const [text, setText] = useState("");
  const [score, setScore] = useState<Outside>();
  const [copied, setCopied] = useState(-1);
  const [error, setError] = useState("");
  const reset = () => { setScore(undefined); setError(""); };
  async function sample() {
    reset();
    try {
      const sample = (await loadOutside()).find((r) => r.translator.startsWith("Qwen3-"));
      if (!sample) throw Error("No saved Qwen run found");
      setCode(sample.lang);
      setText(sample.outputs.join("\n"));
    } catch (e) { setError(problem(e)); }
  }
  function compare() {
    reset();
    try { setScore(scoreOutside(testset, lines(text), language(code), "Pasted results", "")); }
    catch (e) { setError(problem(e)); }
  }
  return <details className="batch">
    <summary>Test the full benchmark · {inputs.length} lines</summary>
    <p><a download="english.txt" href={download(inputs)}>Download the generated English sentences</a> and translate them in order, one per line.
      Or load the saved local Qwen3 run to reproduce its scores.</p>
    <p>For a website such as Google Translate, paste {parts.length} parts one after another and add each answer below the last one.</p>
    <div className="row">
      {parts.map((p, i) => <button key={i} type="button" onClick={() => { navigator.clipboard?.writeText(p.join("\n")).then(() => setCopied(i), () => {}); }}>
        {copied === i ? "Copied" : `Copy part ${i + 1}`} ({p.length} lines)</button>)}
    </div>
    <label>Benchmark responses<textarea rows={5} value={text} onChange={(e) => {reset(); setText(e.target.value);}} /></label>
    <div className="row">
      <label>Target language<select value={code} onChange={(e) => {reset(); setCode(e.target.value);}}>
        {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
      </select></label>
      <button onClick={() => void sample()}>Load Qwen responses</button>
      <button className="primary" disabled={!text.trim()} onClick={compare}>Score benchmark</button>
      <span className="hint">{lines(text).length} of {inputs.length} lines</span>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    {score && <BatchResult result={score}/>}
  </details>;
}
