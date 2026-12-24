import { Batch } from "./Batch.tsx";
import { useMemo, useState } from "react";
import type { Result } from "../core/check.ts";
import { LANGUAGES, language } from "../core/languages.ts";
import { compare, lines, nextWordings, sentences } from "../core/paste.ts";
import { loadRaw } from "./data.ts";
import { Badge, Facts, headline, problem, Proof, TwinTable } from "./parts.tsx";

const SAMPLE = { lang: "bn", text: "Take 250 mg every other day." };

export function AnyTranslator() {
  const [text, setText] = useState(SAMPLE.text);
  const [code, setCode] = useState("");
  const [pasted, setPasted] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const source = text.trim();
  const list = useMemo(() => (source ? sentences(source) : []), [source]);
  const lang = language(code);
  const reset = () => { setResult(null); setError(""); setCopied(false); };

  async function sample() {
    reset(); setText(SAMPLE.text); setCode(SAMPLE.lang);
    try {
      const item = (await loadRaw(SAMPLE.lang)).items.find((i) => i.source === SAMPLE.text)!;
      const out = new Map(item.twins.map((t) => [t.text, t.output]));
      setPasted(sentences(SAMPLE.text).map((s) => out.get(s) ?? item.output).join("\n"));
    } catch (e) { setError(problem(e)); }
  }
  function run() {
    reset();
    try { setResult(compare(source, pasted, lang)); } catch (e) { setError(`${problem(e)}.`); }
  }
  const more = result ? nextWordings(result, lang) : [];

  return (
    <>
      <section className="intro">
        <h1>Test any translator</h1>
        <p>Use the app, website or chatbot you already have. Copy these sentences into it, then paste its answer back here.</p>
      </section>
      <Batch />
      <ol className="steps">
        <li>
          <label>Instruction in English
            <textarea rows={2} maxLength={300} value={text} onChange={(e) => { setText(e.target.value); setPasted(""); reset(); }} />
          </label>
        </li>
        <li>
          <h2>Translate these {list.length > 1 ? `${list.length} lines` : "lines"}</h2>
          {list.length > 1 ? (
            <>
              <pre>{list.join("\n")}</pre>
              <button onClick={() => { navigator.clipboard?.writeText(list.join("\n")).then(() => setCopied(true), () => {}); }}>{copied ? "Copied" : "Copy all lines"}</button>
              <p className="hint">Keep one sentence on each line. If your translator merges lines, translate them one at a time.</p>
            </>
          ) : <p>No detail that can be tested was found in this instruction. That is not a sign that it is safe.</p>}
        </li>
        <li>
          <label>Paste the translations, one on each line
            <textarea rows={Math.max(4, list.length)} dir="auto" value={pasted} onChange={(e) => { setPasted(e.target.value); reset(); }} />
          </label>
          <div className="row">
            <label>Language, to check the numbers too
              <select value={code} onChange={(e) => { setCode(e.target.value); reset(); }}>
                <option value="">Another language</option>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </label>
            <button className="primary" disabled={!pasted.trim() || list.length < 2} onClick={run}>Compare</button>
            <button onClick={() => void sample()}>Fill in a sample</button>
            <span className="hint">{lines(pasted).length} of {list.length} lines</span>
          </div>
          <p className="hint">The sample is saved output from the Bengali model in this project.</p>
        </li>
      </ol>
      {error && <p role="alert" className="error">{error}</p>}
      {result && (
        <section className="result" aria-label="Comparison">
          <p className="meta"><Badge v={result.verdict} /> <span>From the text you pasted</span></p>
          <h2>{headline(result, lang)}</h2>
          {result.twins.filter((t) => t.identical).map((t) => <Proof key={t.text} result={result} twin={t} lang={lang} />)}
          {result.concerns.length > 0 && <ul>{result.concerns.map((c) => <li key={c.detail}>{c.detail}.</li>)}</ul>}
          {(result.verdict === "clear" || result.verdict === "partial") && <p>This does not mean the translation is correct.{!lang && " Numbers were not checked, because the language is not one we know."}</p>}
          <Facts parsed={result.parsed} />
          <TwinTable twins={result.twins} lang={lang} />
          {more.length > 0 && (
            <>
              <h3>Wordings to try next</h3>
              <p>These are untested with your translator. Pick one to get a new set of lines.</p>
              <ul className="next">{more.map((t) => <li key={t}><button onClick={() => { setText(t); setPasted(""); reset(); scrollTo({ top: 0, behavior: "smooth" }); }}>{t}</button></li>)}</ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
